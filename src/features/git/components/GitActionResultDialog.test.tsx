import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import * as clipboard from '../../../lib/clipboard'
import * as errorLog from '../../../lib/error-log-api'
import { t } from '../i18n'
import { useTaskStore } from '../store/tasks'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { GitActionResultDialog } from './GitActionResultDialog'

it('keeps copy feedback with its Action output while retaining the log and final result', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const workspace = useWorkspace.getState()
  const tasks = useTaskStore.getState()
  const root = '/repo'
  workspace.setActiveRoot(root)
  const first = {
    id: 'one',
    root,
    taskId: 'demo',
    label: 'Check',
    command: 'echo check',
    cwd: '',
    output: 'first log',
    status: 'success' as const,
    code: 0,
  }
  useTaskStore.setState({
    executions: { one: first, two: { ...first, id: 'two', output: 'second log' } },
  })
  const toast = vi.spyOn(useUi.getState(), 'toast')
  const record = vi.spyOn(errorLog, 'recordCapturedError').mockImplementation(() => {})
  let finish!: () => void
  const write = vi
    .spyOn(clipboard, 'writeClipboard')
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('Copy failed'))
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
  const host = document.createElement('div')
  const renderer = createRoot(host)
  const render = (id: string) =>
    act(async () => renderer.render(<GitActionResultDialog executionId={id} onClose={() => {}} />))
  const copy = () =>
    act(async () =>
      host
        .querySelector<HTMLButtonElement>(`[aria-label="${t('git.actions.copyOutput')}"]`)!
        .click(),
    )
  const local = () => host.querySelector('h2')!.parentElement!.querySelector('[data-notice-kind]')
  try {
    await render('one')
    await copy()
    expect(write).toHaveBeenCalledWith('first log', expect.any(Function))
    expect(local()?.textContent).toBe(t('git.actions.copyOutput'))
    await copy()
    expect(local()?.textContent).toBe('Copy failed')
    expect(record).toHaveBeenCalledOnce()
    expect(host.querySelector('section [role="status"]')?.textContent).toBe(
      t('git.actions.resultSuccess'),
    )
    await copy()
    await render('two')
    await act(async () => finish())
    expect(host.querySelector('pre')?.textContent).toBe('second log')
    expect(local()).toBeNull()
    expect(toast).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    useWorkspace.setState(workspace, true)
    useTaskStore.setState(tasks, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
