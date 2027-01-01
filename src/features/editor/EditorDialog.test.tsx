import { EditorSelection, EditorState, StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { t } from '../git/i18n'
import { editorApi, MAX_EDITOR_LINES, type EditorDocument } from '../git/lib/editorApi'
import * as gitErrors from '../git/lib/gitErrors'
import { useSettings } from '../git/store/settings'
import EditorDialog from './EditorDialog'
import { hasEditor, requestEditorClose } from './guard'
import { editConfigFile } from './config-entry'
import * as search from './search'

const base: EditorDocument = {
  text: 'foo bar foo\nfoo\n',
  version: 'first',
  eol: 'crlf',
  encoding: 'utf8-bom',
}
let host: HTMLDivElement, root: Root
const prevSettings = useSettings.getState()
const priorClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const clipboard = { writeText: vi.fn(), readText: vi.fn() }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom cannot measure caret rectangles. The real editor still owns input, selection and history.
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  clipboard.writeText.mockReset().mockResolvedValue(undefined)
  clipboard.readText.mockReset()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  useSettings.setState({ editorSyntaxHighlight: false })
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  if (priorClipboard) Object.defineProperty(navigator, 'clipboard', priorClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
  useSettings.setState(prevSettings)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function activeView() {
  const content = document.querySelector<HTMLElement>('.cm-content')!
  return EditorView.findFromDOM(content)!
}
async function renderEditor() {
  const onClose = vi.fn(),
    onSaved = vi.fn()
  const api = {
    open: vi.fn().mockResolvedValue(base),
    save: vi.fn().mockResolvedValue({ ...base, version: 'second' }),
  }
  await act(async () =>
    root.render(
      <EditorDialog
        root="/demo"
        path="src/file.ts"
        onClose={onClose}
        onSaved={onSaved}
        api={api}
      />,
    ),
  )
  return { view: activeView(), api, onClose, onSaved }
}

function key(key: string, opts: KeyboardEventInit = {}, target = activeView().contentDOM) {
  return act(async () => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key,
        keyCode: key.toUpperCase().charCodeAt(0),
        ...opts,
      }),
    )
  })
}
const mod = navigator.platform.includes('Mac') ? { metaKey: true } : { ctrlKey: true }
const insert = (text: string) =>
  act(async () => {
    const view = activeView()
    view.dispatch(view.state.replaceSelection(text))
  })
function click(label: string, scope: ParentNode = document) {
  const button = [...scope.querySelectorAll('button')]
    .reverse()
    .find((el) => el.textContent?.trim() === label || el.getAttribute('aria-label') === label)
  expect(button, label).toBeDefined()
  return act(async () => button!.click())
}
async function menu(label: string) {
  await act(async () => {
    activeView().contentDOM.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
  })
  const target = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
    (el) => el.title === label,
  )
  expect(target, label).toBeDefined()
  await act(async () => target!.click())
}

function setInput(target: HTMLInputElement, value: string) {
  return act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const searchField = (label: '查找' | '替换为') =>
  host.querySelector<HTMLInputElement>(`[role=search] input[aria-label="${t(label)}"]`)!

it('uses real CodeMirror ranges, history, local search, IME guards and saves the unformatted text', async () => {
  const { view, api } = await renderEditor()
  for (const opts of [{ isComposing: true }, { keyCode: 229 }]) {
    await key('d', { ...mod, ...opts })
    expect(view.state.selection.main.empty).toBe(true)
  }
  await key('d', mod)
  expect(view.state.selection.main.to).toBe(3)
  await key('d', mod)
  expect(view.state.selection.ranges.map((r) => r.from)).toEqual([0, 8])
  await insert('中文')
  expect(view.state.doc.toString()).toBe('中文 bar 中文\nfoo\n')
  await key('z', mod)
  expect(view.state.doc.toString()).toBe(base.text)
  await key('Escape')
  expect(view.state.selection.ranges).toHaveLength(1)
  await key('L', { ...mod, shiftKey: true })
  expect(view.state.selection.ranges).toHaveLength(3)
  await key('Escape')
  await key('f', mod)
  const search = host.querySelector('input')!
  expect(search.value).toBe('foo')
  await key('Enter', {}, search)
  expect(view.state.selection.main.from).toBe(8)
  await key('Enter', { shiftKey: true }, search)
  expect(view.state.selection.main.from).toBe(0)
  await key('Escape', {}, search)
  expect(host.querySelector('input')).toBeNull()
  await insert('  <b>  ')
  await key('s', { ...mod, isComposing: true })
  expect(api.save).not.toHaveBeenCalled()
  await key('s', mod)
  expect(api.save).toHaveBeenCalledWith('/demo', 'src/file.ts', 'first', '  <b>   bar foo\nfoo\n')
  expect(host.querySelector('.cm-content b')).toBeNull()
})

it('keeps all ranges on a failed or stale cut and distributes clipboard lines in selection order', async () => {
  const { view } = await renderEditor()
  await act(async () =>
    view.dispatch({
      selection: EditorSelection.create([
        EditorSelection.range(0, 3),
        EditorSelection.range(8, 11),
      ]),
    }),
  )
  clipboard.writeText.mockRejectedValueOnce(new Error('blocked'))
  await menu(t('剪切'))
  expect(view.state.doc.toString()).toBe(base.text)
  expect(clipboard.writeText).toHaveBeenCalledWith('foo\nfoo')
  let finish!: () => void
  clipboard.writeText.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  await menu(t('剪切'))
  await act(async () => {
    view.dispatch({ selection: EditorSelection.single(0) })
    finish()
  })
  expect(view.state.doc.toString()).toBe(base.text)
  await key('d', mod)
  await key('d', mod)
  clipboard.readText.mockResolvedValueOnce('one\r\ntwo')
  await menu(t('粘贴'))
  expect(view.state.doc.toString()).toBe('one bar two\nfoo\n')
})

it('awaits the exact save snapshot, preserves newer changes and resolves shell close only on a decision', async () => {
  const { view, api, onClose, onSaved } = await renderEditor()
  expect(hasEditor()).toBe(true)
  let finish!: (saved: EditorDocument) => void
  api.save.mockImplementationOnce(
    () =>
      new Promise<EditorDocument>((resolve) => {
        finish = resolve
      }),
  )
  await insert('a')
  await key('s', mod)
  await key('s', mod)
  expect(api.save).toHaveBeenCalledTimes(1)
  const closing = requestEditorClose()
  await insert('b')
  await act(async () => finish({ ...base, version: 'new' }))
  expect(await closing).toBe(false)
  expect(view.state.doc.toString()).toBe('ab' + base.text)
  expect(onSaved).toHaveBeenCalledOnce()
  let answer!: Promise<boolean>
  await act(async () => {
    answer = requestEditorClose()
  })
  expect(await requestEditorClose()).toBe(false)
  await click(t('common.cancel'))
  expect(await answer).toBe(false)
  expect(onClose).not.toHaveBeenCalled()
  await act(async () => {
    answer = requestEditorClose()
  })
  await click(t('common.save'))
  expect(await answer).toBe(true)
  expect(api.save).toHaveBeenLastCalledWith('/demo', 'src/file.ts', 'new', 'ab' + base.text)
  expect(onClose).toHaveBeenCalledOnce()
})

it('does not lose the draft on a stale write, cancelled reload or failed retry', async () => {
  const { api, onClose } = await renderEditor()
  api.save.mockRejectedValueOnce({ code: 'git.graphChanged' })
  await insert('draft ')
  await key('s', mod)
  expect(host.querySelector('[role=alert]')?.textContent).toBe(t('编辑器外部修改'))
  await key('s', mod)
  expect(api.save).toHaveBeenCalledOnce()
  await click(t('git.actions.reloadEnvironment'))
  await click(t('common.cancel'))
  expect(api.open).toHaveBeenCalledOnce()
  api.open.mockRejectedValueOnce({ code: 'editor.missing' })
  await click(t('git.actions.reloadEnvironment'))
  await click(t('git.actions.reloadEnvironment'))
  expect(activeView().state.doc.toString()).toBe('draft ' + base.text)
  expect(onClose).not.toHaveBeenCalled()
  await click(t('git.actions.reloadEnvironment'))
  await click(t('git.actions.reloadEnvironment'))
  expect(activeView().state.doc.toString()).toBe(base.text)
  expect(await requestEditorClose()).toBe(true)
})

it('opens the controlled preferences target only once and blocks invalid JSON before the native write', async () => {
  const open = vi
    .spyOn(editorApi, 'openConfig')
    .mockResolvedValue({ ...base, path: '/config/preferences.json', text: '{}' })
  const save = vi.spyOn(editorApi, 'saveConfig').mockResolvedValue({ ...base, version: 'new' })
  await act(async () => editConfigFile('preferences', null))
  try {
    await act(async () => editConfigFile('preferences', null))
    expect(open).toHaveBeenCalledOnce()
    const view = activeView()
    expect(view.contentDOM.getAttribute('aria-label')).toBe('/config/preferences.json')
    const patch = vi.spyOn(useSettings.getState(), 'patch')
    const initial = useSettings.getState().editorSyntaxHighlight
    await click(t('语法高亮'))
    expect(
      document.querySelector(`[aria-label="${t('语法高亮')}"]`)?.getAttribute('aria-pressed'),
    ).toBe(String(!initial))
    expect(patch).not.toHaveBeenCalled()
    for (const invalid of ['{', '[]', '{"fontSize":"wrong"}']) {
      await key('a', mod)
      await insert(invalid)
      await key('s', mod)
      expect(save).not.toHaveBeenCalled()
      expect(document.querySelector('[role=alert]')?.textContent).toBe(t('编辑器配置无效'))
      expect(view.state.doc.toString()).toBe(invalid)
    }
    const text = '{  "futureField": [123]  }\n'
    await key('a', mod)
    await insert(text)
    await key('s', mod)
    expect(save).toHaveBeenCalledWith('preferences', null, 'first', text)
  } finally {
    await act(async () => {
      void requestEditorClose()
    })
    if (hasEditor()) await click(t('不保存'))
  }
  expect(hasEditor()).toBe(false)
})

it('wraps exact, case-insensitive and whole-word matches in the current draft', async () => {
  const { view } = await renderEditor()
  await key('a', mod)
  await insert('foo Foo foo_bar foo')
  await act(async () => view.dispatch({ selection: EditorSelection.single(0, 3) }))
  await key('f', mod)
  const search = host.querySelector('input')!
  await key('Enter', {}, search)
  expect(view.state.selection.main.from).toBe(4)
  await click(t('区分大小写'))
  await click(t('下一个匹配项'))
  expect(view.state.selection.main.from).toBe(8)
  await click(t('全词匹配'))
  await click(t('上一个匹配项'))
  expect(view.state.selection.main.from).toBe(0)
  await click(t('下一个匹配项'))
  expect(view.state.selection.main.from).toBe(16)
  await click(t('下一个匹配项'))
  expect(view.state.selection.main.from).toBe(0)
})

it.each([
  ['MacIntel', 'ƒ', { metaKey: true, altKey: true, code: 'KeyF' }],
  ['Win32', 'h', { ctrlKey: true }],
] as const)(
  'keeps replace shortcuts local to the dialog on %s and ignores IME/repeat',
  async (platform, letter, modifiers) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
    const { view } = await renderEditor()
    await act(async () => view.dispatch({ selection: EditorSelection.single(0, 3) }))
    await key(letter, { ...modifiers, isComposing: true })
    await key(letter, { ...modifiers, keyCode: 229 })
    expect(host.querySelector('[role=search]')).toBeNull()
    await key(letter, modifiers)
    expect(searchField('查找').value).toBe('foo')
    const field = searchField('替换为')
    expect(document.activeElement).toBe(field)
    await setInput(field, '$1')
    for (const guard of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }])
      await key('Enter', guard, field)
    expect(view.state.doc.toString()).toBe(base.text)
    await key('Enter', {}, field)
    expect(view.state.doc.toString()).toBe('$1 bar foo\nfoo\n')
    expect(view.state.selection.main.from).toBe(7)
    await key('Escape', {}, field)
    expect(host.querySelector('[role=search]')).toBeNull()
    expect(view.hasFocus).toBe(true)
  },
)

it('shares literal search options across replace, empty replace-all, undo and save', async () => {
  const { view, api } = await renderEditor()
  await key('a', mod)
  const text = 'foo Foo foo_bar foo'
  await insert(text)
  await act(async () => view.dispatch({ selection: EditorSelection.single(0) }))
  await key('f', mod)
  const query = searchField('查找')
  await setInput(query, 'foo')
  await click(t('全词匹配'))
  await click(t('区分大小写'))
  await click(t('替换'))
  expect(document.activeElement).toBe(searchField('替换为'))
  await setInput(searchField('替换为'), '猫')
  await click(t('替换当前'))
  expect(view.state.doc.toString()).toBe('猫 Foo foo_bar foo')
  await click(t('撤销'))
  expect(view.state.doc.toString()).toBe(text)
  await setInput(searchField('替换为'), '')
  await click(t('全部替换'))
  expect(view.state.doc.toString()).toBe(' Foo foo_bar ')
  expect(host.querySelector('header [role=status]')?.textContent).toBe(
    t('已替换 {count} 处', { count: 2 }),
  )
  await click(t('撤销'))
  expect(view.state.doc.toString()).toBe(text)
  await click(t('重做'))
  expect(view.state.doc.toString()).toBe(' Foo foo_bar ')
  await click(t('替换'))
  expect(searchField('替换为')).toBeNull()
  expect(searchField('查找').value).toBe('foo')
  await key('s', mod, query)
  expect(api.save).toHaveBeenCalledExactlyOnceWith('/demo', 'src/file.ts', 'first', ' Foo foo_bar ')
})

it('does not mutate on a miss or in read-only mode and keeps find available', async () => {
  const { view } = await renderEditor()
  await menu(t('替换'))
  const query = searchField('查找')
  expect(document.activeElement).toBe(query)
  await setInput(query, 'missing')
  await click(t('全部替换'))
  expect(host.querySelector('header [role=status]')?.textContent).toBe(t('未找到匹配项'))
  await act(async () =>
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) }),
  )
  await setInput(query, 'foo')
  for (const label of ['替换当前', '全部替换'] as const) {
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === t(label))
    expect(button?.disabled).toBe(true)
  }
  await key('Enter', {}, searchField('替换为'))
  await key('Enter', {}, query)
  expect(view.state.selection.main.to).toBe(3)
  expect(view.state.doc.toString()).toBe(base.text)
})

it('cancels pending replacements on input, stop, folding, saving and closing without stale feedback', async () => {
  const { view } = await renderEditor()
  await menu(t('替换'))
  const query = searchField('查找')
  await setInput(query, 'foo')
  const run = vi.spyOn(search, 'runEditorSearch')
  const pending = async () => {
    run.mockImplementationOnce(
      (_view, _query, _action, signal) =>
        new Promise((resolve) =>
          signal.addEventListener('abort', () => resolve(42), { once: true }),
        ),
    )
    await click(t('全部替换'))
    expect(host.querySelector('[role=search]')?.getAttribute('aria-busy')).toBe('true')
    return run.mock.calls.at(-1)![3]
  }
  const edited = await pending()
  await setInput(searchField('替换为'), 'bar')
  expect(edited.aborted).toBe(true)
  const stopped = await pending()
  await click(t('common.cancel'))
  expect(stopped.aborted).toBe(true)
  const folded = await pending()
  await click(t('替换'))
  expect(folded.aborted).toBe(true)
  await click(t('替换'))
  const saved = await pending()
  await key('s', mod, query)
  expect(saved.aborted).toBe(true)
  const closed = await pending()
  await key('Escape', {}, query)
  expect(closed.aborted).toBe(true)
  expect(view.state.doc.toString()).toBe(base.text)
  expect(host.textContent).not.toContain(t('已替换 {count} 处', { count: 42 }))
})

it('pauses highlighting on a long single line and recovers immediately on undo', async () => {
  useSettings.setState({ editorSyntaxHighlight: true })
  await renderEditor()
  const toggle = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('语法高亮')}"]`)!
  await key('a', mod)
  await insert('a'.repeat(8192))
  expect(toggle.disabled).toBe(true)
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  expect(toggle.dataset.tip).toBe(t('大文件或超长行已暂停语法高亮'))
  await click(t('撤销'))
  expect(toggle.disabled).toBe(false)
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
})

it('distinguishes oversized line counts from byte limits without applying partial edits', async () => {
  const { view } = await renderEditor()
  clipboard.readText.mockResolvedValueOnce('\n'.repeat(MAX_EDITOR_LINES))
  await menu(t('粘贴'))
  expect(host.querySelector('header [role=alert]')?.textContent).toBe(t('编辑器行数过多'))
  await menu(t('替换'))
  await setInput(searchField('查找'), 'foo')
  const run = vi.spyOn(search, 'runEditorSearch')
  for (const [result, message] of [
    ['tooLarge', '编辑器文件过大'],
    ['tooManyLines', '编辑器行数过多'],
  ] as const) {
    run.mockResolvedValueOnce(result)
    await click(t('全部替换'))
    expect(host.querySelector('header [role=alert]')?.textContent).toBe(t(message))
  }
  expect(view.state.doc.toString()).toBe(base.text)
})

it('drops stale Prism results and stops jobs on toggle without resetting editing or preview preferences', async () => {
  vi.useFakeTimers()
  const jobs: WorkerStub[] = []
  class WorkerStub {
    constructor() {
      jobs.push(this)
    }
    postMessage = vi.fn()
    terminate = vi.fn()
    onmessage?: (event: { data: unknown }) => void
  }
  vi.stubGlobal('Worker', WorkerStub)
  useSettings.setState({ gitSyntaxHighlight: false, editorSyntaxHighlight: true })
  const { view } = await renderEditor()
  const tick = () =>
    act(async () => {
      vi.advanceTimersByTime(300)
    })
  await tick()
  expect(jobs).toHaveLength(1)
  const reply = jobs[0].onmessage!
  await insert('const ')
  expect(jobs[0].terminate).toHaveBeenCalledOnce()
  const tokens = { data: { new: [[[0, 5, 'keyword']]] } }
  await act(async () => reply(tokens))
  expect(host.querySelector('.syntax-keyword')).toBeNull()
  await tick()
  await act(async () => jobs[1].onmessage!(tokens))
  expect(host.querySelector('.syntax-keyword')?.textContent).toBe('const')
  await insert('x = ')
  await tick()
  await act(async () => useSettings.setState({ editorSyntaxHighlight: false }))
  expect(jobs[2].terminate).toHaveBeenCalledOnce()
  expect(host.querySelector('.syntax-keyword')).toBeNull()
  expect(view.state.doc.toString()).toBe('const x = ' + base.text)
  expect(useSettings.getState().gitSyntaxHighlight).toBe(false)
  await key('z', mod)
  expect(view.state.doc.toString()).not.toBe('const x = ' + base.text)
})

it('reuses a validated open result once, retaining its version after the caller releases it, and reads on reload', async () => {
  const api = {
    open: vi.fn().mockResolvedValue({ ...base, text: 'new disk contents' }),
    save: vi.fn().mockRejectedValue({ code: 'git.graphChanged' }),
  }
  const render = (initialDocument?: EditorDocument) =>
    act(async () =>
      root.render(
        <EditorDialog
          root="/demo"
          path="src/file.ts"
          initialDocument={initialDocument}
          api={api}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />,
      ),
    )
  await render(base)
  const view = activeView()
  expect(document.activeElement).toBe(view.contentDOM)
  await render()
  expect(api.open).not.toHaveBeenCalled()
  await insert('draft')
  await key('s', mod)
  expect(api.save).toHaveBeenCalledWith('/demo', 'src/file.ts', 'first', 'draft' + base.text)
  await click(t('git.actions.reloadEnvironment'))
  await click(t('git.actions.reloadEnvironment'))
  expect(api.open).toHaveBeenCalledOnce()
  expect(activeView().state.doc.toString()).toBe('new disk contents')
})

it('keeps clean and dirty editors and their pending decisions open and focused after backdrop clicks', async () => {
  const { view, onClose } = await renderEditor()
  async function backdrop() {
    const modal = [...host.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1)!
    const focus = document.activeElement
    expect(modal.contains(focus)).toBe(true)
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    await act(async () => {
      modal.parentElement!.dispatchEvent(event)
      modal.parentElement!.click()
    })
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(focus)
    expect(modal.isConnected).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
  }
  await backdrop()
  await insert('draft')
  await key('d', mod)
  const selection = view.state.selection
  await backdrop()
  expect(view.state.selection.eq(selection)).toBe(true)
  expect(host.querySelectorAll('[role=dialog]')).toHaveLength(1)
  let closing!: Promise<boolean>
  await act(async () => {
    closing = requestEditorClose()
  })
  expect(host.querySelectorAll('[role=dialog]')).toHaveLength(2)
  await backdrop()
  await click(t('common.cancel'))
  expect(await closing).toBe(false)
  expect(view.state.doc.toString()).toBe('draft' + base.text)
})

it.each(['header', 'footer', 'Escape'])(
  'protects unsaved text when closing from %s',
  async (entry) => {
    const { view, api, onClose } = await renderEditor()
    const close = () =>
      entry === 'Escape' ? key('Escape') : click(t('common.close'), host.querySelector(entry)!)
    const prompt = () =>
      host.querySelector<HTMLElement>(`[role="dialog"][aria-label="${t('未保存的更改')}"]`)
    await insert('draft')
    await close()
    expect(prompt()?.textContent).toContain('src/file.ts')
    expect(onClose).not.toHaveBeenCalled()
    await click(t('common.cancel'), prompt()!)
    expect(prompt()).toBeNull()
    expect(view.state.doc.toString()).toBe('draft' + base.text)
    await close()
    if (entry === 'footer') {
      await click(t('不保存'), prompt()!)
      expect(api.save).not.toHaveBeenCalled()
    } else {
      api.save.mockRejectedValueOnce({ code: 'editor.readOnly' })
      await click(t('common.save'), prompt()!)
      expect(onClose).not.toHaveBeenCalled()
      expect(view.state.doc.toString()).toBe('draft' + base.text)
      await close()
      await click(t('common.save'), prompt()!)
      expect(api.save).toHaveBeenLastCalledWith(
        '/demo',
        'src/file.ts',
        'first',
        'draft' + base.text,
      )
    }
    expect(onClose).toHaveBeenCalledOnce()
  },
)

it('shows the file title and keeps the toolbar save icon and footer save button in sync', async () => {
  const path = 'C:\\example\\' + 'a🎨目录'.repeat(45) + '\\component.tsx'
  const file = { ...base, path }
  const api = { open: vi.fn(), save: vi.fn().mockResolvedValue({ ...file, version: 'saved' }) }
  await act(async () =>
    root.render(
      <EditorDialog
        root=""
        path="placeholder"
        initialDocument={file}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        api={api}
      />,
    ),
  )
  const heading = host.querySelector('header h2')!
  expect(heading.getAttribute('title')).toBe(path)
  expect(heading.querySelector('svg path')).not.toBeNull()
  expect(heading.querySelector('.git-file-name')?.textContent).toBe(path)
  expect(heading.querySelector('.git-file-name .truncate')?.getAttribute('data-tip')).toBe(path)
  expect(heading.querySelector('.text-accent')?.textContent).toBe('.tsx')
  expect(
    host.querySelector(`footer button[aria-label="${t('语法高亮')}"]`)?.previousElementSibling
      ?.textContent,
  ).toContain('CRLF')
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`header button[aria-label="${label}"]`)!
  const save = button(t('common.save')),
    undo = button(t('撤销')),
    redo = button(t('重做'))
  const footerSave = [...host.querySelectorAll<HTMLButtonElement>('footer button')].find(
    (button) => button.textContent === t('common.save'),
  )!
  expect(footerSave.nextElementSibling?.textContent).toBe(t('common.close'))
  expect(save.textContent).toBe('')
  expect(footerSave.disabled).toBe(true)
  for (const action of [save, undo, redo]) {
    expect(action.disabled).toBe(true)
    expect(action.querySelector('svg')).not.toBeNull()
    expect(action.dataset.tip).toContain(action.getAttribute('aria-label'))
  }
  const view = activeView()
  await key('d', mod)
  await key('d', mod)
  await insert('new')
  expect(heading.querySelector('[role=img]')?.getAttribute('aria-label')).toBe(t('未保存的更改'))
  expect(undo.disabled || save.disabled).toBe(false)
  expect(footerSave.disabled).toBe(false)
  await act(async () => undo.click())
  expect(view.state.doc.toString()).toBe(base.text)
  expect(view.state.selection.ranges).toHaveLength(2)
  expect(view.hasFocus).toBe(true)
  expect(save.disabled).toBe(true)
  expect(footerSave.disabled).toBe(true)
  expect(redo.disabled).toBe(false)
  await act(async () => redo.click())
  expect(redo.disabled).toBe(true)
  await act(async () => save.click())
  expect(api.save).toHaveBeenCalledWith('', 'placeholder', 'first', 'new bar new\nfoo\n')
  expect(save.disabled).toBe(true)
  expect(undo.disabled).toBe(false)
  await act(async () => undo.click())
  expect(save.disabled).toBe(false)
  await act(async () => footerSave.click())
  expect(api.save).toHaveBeenLastCalledWith('', 'placeholder', 'saved', base.text)
  expect(save.disabled && footerSave.disabled).toBe(true)
  await insert('readonly draft')
  await act(async () =>
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) }),
  )
  for (const action of [save, footerSave, undo, redo]) expect(action.disabled).toBe(true)
  await key('s', mod)
  expect(api.save).toHaveBeenCalledTimes(2)
})

it('respects the controlled log limit and preserves embedded CRLF without logging failures back into this file', async () => {
  const text = 'one\r\ntwo\n'
  const log: EditorDocument = {
    ...base,
    path: '/config/error.log',
    text,
    eol: 'raw',
    encoding: 'utf8',
    maxBytes: 16,
  }
  const record = vi.spyOn(gitErrors, 'logGitError')
  vi.spyOn(editorApi, 'openConfig').mockResolvedValue(log)
  const save = vi
    .spyOn(editorApi, 'saveConfig')
    .mockResolvedValueOnce({ ...log, version: 'second' })
    .mockRejectedValueOnce({ code: 'git.graphChanged' })
  await act(async () => editConfigFile('error-log', null))
  try {
    const view = activeView()
    expect(view.state.doc.toString()).toBe(text)
    expect(document.querySelector('footer')?.textContent).toContain('LF / CRLF')
    expect(
      document.querySelector<HTMLButtonElement>(`footer button[aria-label="${t('语法高亮')}"]`)
        ?.disabled,
    ).toBe(true)
    clipboard.readText.mockResolvedValueOnce('abcdefgh')
    await menu(t('粘贴'))
    expect(view.state.doc.toString()).toBe(text)
    await insert('prefix ')
    await key('s', mod)
    expect(save).toHaveBeenCalledExactlyOnceWith('error-log', null, 'first', 'prefix ' + text, true)
    await key('z', mod)
    await key('s', mod)
    expect(save).toHaveBeenCalledTimes(2)
    expect(record).not.toHaveBeenCalled()
    expect(document.querySelector('[role=alert]')?.textContent).toBe(t('编辑器外部修改'))
  } finally {
    await act(async () => {
      void requestEditorClose()
    })
    if (hasEditor()) await click(t('不保存'))
  }
})

it('keeps both ends selectable and accents the entire basename when a long file has no extension', async () => {
  for (const name of ['README'.repeat(32), '.' + 'env'.repeat(63) + '尾部']) {
    const path = 'repo.v1/长路径/' + name
    await act(async () =>
      root.render(
        <EditorDialog
          key={path}
          root="/demo"
          path={path}
          initialDocument={base}
          onSaved={vi.fn()}
          onClose={vi.fn()}
        />,
      ),
    )
    const label = host.querySelector('.git-file-name')!
    expect(label.textContent).toBe(path)
    expect(label.querySelector('.truncate')?.getAttribute('data-tip')).toBe(path)
    expect([...label.querySelectorAll('.text-accent')].map((run) => run.textContent).join('')).toBe(
      name,
    )
    expect(label.querySelector('.truncate')?.textContent?.startsWith('repo.v1/')).toBe(true)
    expect(label.querySelector('bdi')?.textContent).toBe(name.slice(-12))
  }
})
