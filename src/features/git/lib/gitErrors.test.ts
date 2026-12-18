import { afterEach, expect, it, vi } from 'vitest'
import * as logApi from '../../../lib/error-log-api'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { reportGitError } from './gitErrors'

afterEach(() => {
  vi.restoreAllMocks()
  useWorkspace.setState({ roots: [], activeRootId: null })
})

it('logs caught Git operation errors without copying command-history data', () => {
  useWorkspace.setState({
    roots: [{ id: '/private/repository', name: 'Repository', isGitRepo: true }],
    activeRootId: '/private/repository',
  })
  const log = vi.spyOn(logApi, 'recordErrorLog').mockImplementation(() => {})
  const show = vi.spyOn(useUi.getState(), 'showGitFailure')
  reportGitError(
    {
      code: 'message',
      params: {
        root: '/private/repository',
        command: 'git push origin main',
        exitCode: '1',
        message: 'fatal: authorization: bearer secret-value',
      },
    },
    '',
    'Push',
  )

  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'git-operation',
      reason: expect.stringContaining('[redacted]'),
      content: expect.stringContaining('Operation: Push'),
    }),
  )
  const entry = log.mock.calls[0][0]
  expect(entry.content).toContain('/private/repository')
  expect(entry.content).toContain('Exit code: 1')
  expect(entry.content).not.toContain('git push')
  expect(entry.reason).not.toContain('secret-value')
  expect(show).toHaveBeenCalledOnce()
})

it('logs a late Git failure without showing it over a different active repository', () => {
  useWorkspace.setState({
    roots: [{ id: '/active/repository', name: 'Active', isGitRepo: true }],
    activeRootId: '/active/repository',
  })
  const log = vi.spyOn(logApi, 'recordErrorLog').mockImplementation(() => {})
  const show = vi.spyOn(useUi.getState(), 'showGitFailure')

  reportGitError(new Error('stale operation failed'), '/inactive/repository', 'Reset All')

  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'git-operation',
      content: expect.stringContaining('Operation: Reset All'),
    }),
  )
  expect(show).not.toHaveBeenCalled()
})

it('does not log normal abandoned Git reads', () => {
  const log = vi.spyOn(logApi, 'recordErrorLog').mockImplementation(() => {})
  const show = vi.spyOn(useUi.getState(), 'showGitFailure')
  reportGitError({ code: 'git.readCancelled', params: {} }, '/repo')
  expect(log).not.toHaveBeenCalled()
  expect(show).not.toHaveBeenCalled()
})
