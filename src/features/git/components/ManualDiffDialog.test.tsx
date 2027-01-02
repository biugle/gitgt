import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as shell from '../../../lib/api'
import { applyLocale, t } from '../i18n'
import { editorApi } from '../lib/editorApi'
import { api } from '../lib/ipc'
import ManualDiffDialog from './ManualDiffDialog'

let host: HTMLDivElement, root: Root

beforeEach(async () => {
  close.mockClear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  applyLocale('en')
  await import('../../editor/CompareEditor')
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<ManualDiffDialog onClose={close} />))
  await vi.waitFor(() => expect(fields()).toHaveLength(2))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function button(label: string) {
  return [...host.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  )!
}

const close = vi.fn()
const fields = () =>
  [...host.querySelectorAll<HTMLElement>('.cm-content')].map((node) =>
    EditorView.findFromDOM(node)!,
  )
async function type(index: number, text: string) {
  const editor = fields()[index]
  await act(async () =>
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } }),
  )
}
it('keeps three independent editors and renders both changes in one aligned grid', async () => {
  const compare = vi
    .spyOn(api, 'compareText')
    .mockResolvedValueOnce('@@ -1 +1 @@\n-base\n+one\n')
    .mockResolvedValueOnce('@@ -1 +1 @@\n-base\n+two\n')
  await type(0, 'base')
  await type(1, 'one')
  await act(async () => button('Add comparison text').click())
  expect(fields()).toHaveLength(3)
  expect(button('Add comparison text')).toBeUndefined()
  await type(2, 'two')
  expect(compare).not.toHaveBeenCalled()
  await act(async () => button('Compare').click())
  expect(compare).toHaveBeenNthCalledWith(1, 'base', 'one', expect.any(String))
  expect(compare).toHaveBeenNthCalledWith(2, 'base', 'two', expect.any(String))
  const grid = host.querySelector('[data-three-diff]')!
  for (const text of ['base', 'one', 'two']) expect(grid.textContent).toContain(text)
  await act(async () => button('Edit').click())
  expect(fields().map((e) => e.state.doc.toString())).toEqual(['base', 'one', 'two'])
  await act(async () => button('Swap comparison sides · Text 3').click())
  await act(async () => button('Remove third text').click())
  await act(async () => button('Don’t save').click())
  expect(fields()).toHaveLength(2)
  await act(async () => button('Add comparison text').click())
  expect(fields().map((e) => e.state.doc.toString())).toEqual(['two', 'one', ''])
  expect(button('Compare').disabled).toBe(false)
})
it('ignores the backdrop, swaps whole documents and preserves undo across preview', async () => {
  vi.spyOn(api, 'compareText').mockResolvedValue('')
  await type(0, 'abc')
  await act(async () =>
    host
      .querySelector('[role="dialog"]')!
      .parentElement!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
  )
  expect(close).not.toHaveBeenCalled()
  await act(async () => button('Swap comparison sides · Text 2').click())
  await act(async () => button('Compare').click())
  expect(host.querySelector('[role=status].text-accent.text-lg')?.textContent).toBe(
    t('git.compare.same'),
  )
  await act(async () => button('Edit').click())
  expect(fields()[1].state.doc.toString()).toBe('abc')
  await act(async () =>
    host.querySelectorAll<HTMLButtonElement>('button[aria-label="Undo"]')[1].click(),
  )
  expect(fields()[1].state.doc.toString()).toBe('')
})
it('rejects oversize pastes intact, cancels an abandoned read and ignores its late result', async () => {
  let finish!: (value: string) => void
  vi.spyOn(api, 'compareText').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const cancel = vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  await type(0, 'keep')
  for (const oversized of ['x'.repeat(524289), '中'.repeat(180000)]) {
    await type(0, oversized)
    expect(fields()[0].state.doc.toString()).toBe('keep')
    expect(host.textContent).toContain('512 KiB')
  }
  await act(async () => button('Compare').click())
  await type(1, 'new target')
  expect(cancel).toHaveBeenCalledOnce()
  await act(async () => finish('late'))
  expect(fields()).toHaveLength(2)
})

it('routes macOS Paste once to each clicked pane, including the third draft', async () => {
  await act(async () => button('Add comparison text').click())
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
  vi.spyOn(shell, 'native', 'get').mockReturnValue(true)
  const paste = vi.spyOn(shell.api, 'paste').mockResolvedValue()
  for (const [index, target] of fields().entries()) {
    await act(async () =>
      target.contentDOM.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      ),
    )
    const item = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (el) => el.title === t('粘贴'),
    )
    await act(async () => item!.click())
    expect(document.activeElement).toBe(target.contentDOM)
    expect(paste).toHaveBeenCalledTimes(index + 1)
  }
  expect(paste).toHaveBeenCalledTimes(3)
})

it('keeps Select All, Cut, Copy and Paste together on the clicked editor', async () => {
  await type(1, 'second')
  const target = fields()[1]
  await act(async () =>
    target.contentDOM.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    ),
  )
  const entries = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
  const start = entries.findIndex((el) => el.title === t('全选'))
  expect(start).toBeGreaterThanOrEqual(0)
  expect(entries.slice(start, start + 4).map((el) => el.title)).toEqual([
    t('全选'),
    t('剪切'),
    t('diff.copy'),
    t('粘贴'),
  ])
  await act(async () => entries[start].click())
  expect(target.state.selection.main.from).toBe(0)
  expect(target.state.selection.main.to).toBe(target.state.doc.length)
})

it.each([2, 3])(
  'highlights filenames and switches syntax independently for %i comparison panes',
  async (count) => {
    const path = '/tmp/very-long-example-name.json'
    vi.spyOn(editorApi, 'select').mockResolvedValue({ id: 'test', path, scope: null })
    vi.spyOn(editorApi, 'openSelected').mockResolvedValue({
      text: '{"id":0}',
      encoding: 'utf8',
      eol: 'lf',
      version: '',
    })
    vi.spyOn(editorApi, 'finishSelection').mockResolvedValue(undefined)
    await act(async () => button(t('git.settings.chooseFile')).click())
    expect(host.querySelector('.git-file-name .text-accent')?.textContent).toBe('.json')
    expect(host.querySelector('.git-file-name')?.textContent).toBe('very-long-example-name.json')
    if (count === 3) await act(async () => button('Add comparison text').click())
    for (let i = 1; i < count; i++) await type(i, '{"id":' + i + '}')
    const switches = () =>
      [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].filter(
        (b) => b.ariaLabel?.startsWith(t('语法高亮')) && !b.closest('[style*="display: none"]'),
      )
    const pressed = () => switches().map((b) => b.getAttribute('aria-pressed') === 'true')
    expect(pressed()).toEqual(Array(count).fill(true))
    vi.spyOn(api, 'compareText').mockResolvedValue('@@ -1 +1 @@\n-{"id":0}\n+{"id":1}\n')
    await act(async () => button('Compare').click())
    expect(pressed()).toEqual(Array(count).fill(true))
    expect(host.querySelector('[data-manual-diff] .git-file-name .text-accent')?.textContent).toBe(
      '.json',
    )
    await act(async () => switches()[1].click())
    expect(pressed()).toEqual(count === 3 ? [true, false, true] : [true, false])
    await act(async () => button('Edit').click())
    await act(async () => button('Swap comparison sides · Text 2').click())
    expect(pressed()).toEqual(count === 3 ? [false, true, true] : [false, true])
    vi.mocked(api.compareText).mockResolvedValue('')
    for (let i = 0; i < count; i++) await type(i, 'identical')
    await act(async () => button('Compare').click())
    expect(host.querySelector('[role=status].text-accent.text-lg')?.textContent).toBe(
      t('git.compare.same'),
    )
  },
)
