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

  await runGitAction('/repo', action, vi.fn())

  expect(toast).toHaveBeenCalledWith(expect.stringContaining(action.name), 'success')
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
