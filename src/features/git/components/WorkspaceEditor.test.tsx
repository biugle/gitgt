import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { t } from '../i18n'
import { editorApi, type EditorDocument } from '../lib/editorApi'
import { api } from '../lib/ipc'
import { editWorktreeFile } from '../lib/worktreeEditor'
import { useGit } from '../store/git'
import { useSettings } from '../store/settings'
import { useTabs } from '../store/tabs'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { GitGraphFiles } from './GitGraphFiles'
import { WorkspaceEditor } from './WorkspaceEditor'

const loaded = vi.hoisted(() => vi.fn())
vi.mock('../../editor/EditorDialog', () => {
  loaded()
  return {
    default: ({
      path,
      onClose,
      onSaved,
    }: {
      path: string
      onClose: () => void
      onSaved: () => void
    }) => (
      <div role="dialog">
        <button onClick={onSaved}>{path}</button>
        <button onClick={onClose}>Close</button>
      </div>
    ),
  }
})

let host: HTMLDivElement, renderer: Root
const root = '/repo'
const rel = 'src/index.ts'
const snapshot: EditorDocument = { text: 'hello', version: 'v1', eol: 'lf', encoding: 'utf8' }
const files = [{ path: rel, status: 'M' }]
const render = (revision: string | null = null, readOnly = false) =>
  act(async () =>
    renderer.render(
      <>
        <WorkspaceEditor root={root} />
        <GitGraphFiles
          revision={revision}
          files={files}
          readOnly={readOnly}
          selected={rel}
          onSelect={() => {}}
        />
      </>,
    ),
  )
const gesture = (type: string) =>
  act(async () => {
    host.querySelector('[role="listitem"]')!.dispatchEvent(new MouseEvent(type, { bubbles: true }))
    await vi.dynamicImportSettled()
  })
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  host = document.createElement('div')
  document.body.append(host)
  renderer = createRoot(host)
  useWorkspace.setState({ activeRootId: root })
  useSettings.setState({ builtinTextEditor: false })
  vi.spyOn(api, 'gitFileExists').mockResolvedValue(true)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(editorApi, 'inspect').mockResolvedValue(null)
  vi.spyOn(editorApi, 'open').mockResolvedValue(snapshot)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useWorkspace.setState({ activeRootId: null })
  useSettings.setState({ builtinTextEditor: false })
  useUi.getState().clearTransient()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('loads the editor only for an eligible local open, refreshing status and diff on save', async () => {
  const choose = vi.spyOn(editorApi, 'choose').mockResolvedValue(null)
  const refresh = vi.spyOn(useGit.getState(), 'refresh').mockResolvedValue(undefined)
  const bump = vi.spyOn(useTabs.getState(), 'bump').mockImplementation(() => {})
  await render()
  await gesture('dblclick')
  await gesture('contextmenu')
  expect(editorApi.inspect).not.toHaveBeenCalled()
  await render('a'.repeat(40))
  await act(async () => useSettings.setState({ builtinTextEditor: true }))
  await gesture('contextmenu')
  const edit = () =>
    [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find((button) =>
      button.textContent?.includes(t('打开编辑')),
    )
  expect(edit()?.disabled).toBe(false)
  expect(editorApi.inspect).toHaveBeenCalledWith(root, rel, expect.any(AbortSignal))
  expect(loaded).not.toHaveBeenCalled()
  await gesture('dblclick')
  expect(editorApi.open).toHaveBeenCalledWith(root, rel, expect.any(AbortSignal))
  await act(async () =>
    host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')[1].click(),
  )
  vi.mocked(editorApi.open).mockClear()
  vi.mocked(editorApi.inspect).mockClear()
  await render(null, true)
  await gesture('dblclick')
  await gesture('contextmenu')
  expect(edit()).toBeUndefined()
  expect(editorApi.inspect).not.toHaveBeenCalled()
  expect(editorApi.open).not.toHaveBeenCalled()
  await render()
  await act(async () => editWorktreeFile(root))
  expect(choose).toHaveBeenCalledWith(root)
  vi.mocked(editorApi.open).mockRejectedValueOnce({ code: 'editor.binary' })
  await gesture('dblclick')
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  await gesture('contextmenu')
  expect(edit()?.disabled).toBe(false)
  await act(async () => {
    edit()!.click()
    await vi.dynamicImportSettled()
  })
  expect(loaded).toHaveBeenCalledOnce()
  expect(editorApi.inspect).toHaveBeenCalledOnce()
  expect(editorApi.open).toHaveBeenCalledTimes(2)
  const [save, close] = host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')
  expect(save.textContent).toBe(rel)
  await act(async () => editWorktreeFile(root, 'another.txt'))
  expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1)
  expect(save.textContent).toBe(rel)
  await act(async () => save.click())
  expect(bump).toHaveBeenCalledWith(root)
  expect(refresh).toHaveBeenCalledWith(root, true, false)
  await act(async () => close.click())
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  choose.mockResolvedValue('.env')
  await act(async () => {
    editWorktreeFile(root)
    await vi.dynamicImportSettled()
  })
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('.env')
})

it('cancels a pending open if the preference changes and ignores the stale response', async () => {
  useSettings.setState({ builtinTextEditor: true })
  await render()
  let finish!: (value: EditorDocument) => void
  vi.mocked(editorApi.open).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await act(async () => editWorktreeFile(root, rel))
  const signal = vi.mocked(editorApi.open).mock.calls[0][2]!
  await act(async () => useSettings.setState({ builtinTextEditor: false }))
  expect(signal.aborted).toBe(true)
  await act(async () => finish(snapshot))
  expect(host.querySelector('[role="dialog"]')).toBeNull()
})
