import { afterEach, expect, it, vi } from 'vitest'
import { useGit } from './git'
import { useUi } from './ui'
import { useWorkspace } from './workspace'

const initialGit = useGit.getState()
const initialUi = useUi.getState()
const initialWorkspace = useWorkspace.getState()

afterEach(() => {
  useGit.setState(initialGit, true)
  useUi.setState(initialUi, true)
  useWorkspace.setState(initialWorkspace, true)
})

it('keeps normal abort confirmation and skips it for explicit error recovery', async () => {
  const confirm = vi.fn(async () => false)
  useUi.setState({ confirm })
  useWorkspace.setState({ roots: [] })

  expect(await useGit.getState().abortOperation('/closed-project')).toBe(false)
  expect(confirm).toHaveBeenCalledTimes(1)

  confirm.mockClear()
  expect(
    await useGit.getState().abortOperation('/closed-project', { skipConfirmation: true }),
  ).toBe(false)
  expect(confirm).not.toHaveBeenCalled()
})
