import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from './ipc'
import { branchMutation, useGit } from '../store/git'
import { useTaskStore, type TaskExecution } from '../store/tasks'
import { useUi } from '../store/ui'
import { runGitAction } from './gitActions'

vi.mock('../store/git', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../store/git')>()),
  branchMutation: vi.fn(),
}))

const action = { id: 'deploy', name: 'Deploy service', command: 'npm run deploy' }
const execution = (status: TaskExecution['status']): TaskExecution => ({
  id: 'execution',
  root: '/repo',
  taskId: action.id,
  label: action.name,
  command: action.command,
  cwd: '',
  output: '',
  status,
  code: status === 'success' ? 0 : status === 'failed' ? 1 : null,
  reaped: true,
})

it('publishes idle after the last Action releases its execution lock', async () => {
  const events: unknown[] = []
  const record = (e: Event) => events.push((e as CustomEvent).detail.busy)
  window.addEventListener('git:busy', record)
  try {
    await runGitAction('/repo', action, () => {})
    expect(events).toEqual(['action', null])
  } finally {
    window.removeEventListener('git:busy', record)
  }
})

beforeEach(() => {
  useGit.setState({ busy: null, actionExecution: null })
  vi.spyOn(api, 'gitStatus').mockResolvedValue({ isRepo: true } as never)
  useTaskStore.setState({
    executions: { execution: execution('success') },
    run: vi.fn().mockResolvedValue('execution'),
  })
  vi.mocked(branchMutation).mockImplementation(
    async (_root, _name, run, _bumpGraph, _refreshStatus, onError) => {
      try {
        await run()
        return true
      } catch (error) {
        onError?.(error)
        return false
      }
    },
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  useGit.setState({ busy: null, actionExecution: null })
  useTaskStore.setState({ executions: {} })
  useUi.setState({ gitFailure: null, notice: null })
})

it('shows a green message after an Action completes successfully', async () => {
  const toast = vi.spyOn(useUi.getState(), 'toast')
  const started = vi.fn(() => useGit.getState().actionExecution?.inDialog)

  await runGitAction('/repo', action, started)

  expect(started).toHaveReturnedWith(undefined)
  expect(toast).toHaveBeenCalledWith(expect.stringContaining(action.name), 'success')
})

it('releases the action lock when the result was disposed before startup returned', async () => {
  useTaskStore.setState({ executions: {} })
  expect(await runGitAction('/repo', action, vi.fn())).toBe(false)
  expect(useGit.getState().actionExecution).toBeNull()
  expect(useUi.getState().gitFailure).toBeNull()
})

it('shows a red message for a failed Action even when output is enabled', async () => {
  useTaskStore.setState({ executions: { execution: execution('failed') } })
  const toast = vi.spyOn(useUi.getState(), 'toast')

  await runGitAction('/repo', action, vi.fn(), true)

  expect(toast).toHaveBeenCalledWith(expect.stringContaining(action.name), 'error')
  expect(useUi.getState().gitFailure).toBeNull()
})

it('shows a warning instead of a success message when an Action is stopped', async () => {
  useTaskStore.setState({ executions: { execution: execution('stopped') } })
  const toast = vi.spyOn(useUi.getState(), 'toast')

  await runGitAction('/repo', action, vi.fn())

  expect(toast).toHaveBeenCalledWith(expect.stringContaining(action.name), 'warning')
})

it.each([
  ['success', 'success'],
  ['stopped', 'warning'],
  ['failed', 'error'],
  ['timeout', 'error'],
] as const)('directs %s to the supplied dialog only', async (status, kind) => {
  useTaskStore.setState({ executions: { execution: execution(status) } })
  const feedback = vi.fn()
  const toast = vi.spyOn(useUi.getState(), 'toast')
  const started = vi.fn(() => useGit.getState().actionExecution?.inDialog)
  await runGitAction('/repo', action, started, true, feedback)
  expect(started).toHaveReturnedWith(true)
  expect(feedback).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(action.name), kind)
  expect(toast).not.toHaveBeenCalled()
  expect(useUi.getState().gitFailure).toBeNull()
})

it('reports an already busy runner through the editor only', async () => {
  useGit.setState({ busy: 'commit' })
  const feedback = vi.fn()
  const toast = vi.spyOn(useUi.getState(), 'toast')
  expect(await runGitAction('/repo', action, vi.fn(), false, feedback)).toBe(false)
  expect(feedback).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'warning')
  expect(toast).not.toHaveBeenCalled()
})
