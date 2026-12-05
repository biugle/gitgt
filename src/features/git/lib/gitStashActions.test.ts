import { expect, it, vi } from 'vitest'
import { api } from './ipc'
import { applyPreviousStash, performStashAction } from './gitStashActions'
import { useUi } from '../store/ui'
vi.mock('../store/git', () => ({
  branchMutation: async (_root: string, _kind: string, execute: () => Promise<unknown>) => {
    await execute()
    return true
  },
}))
it('applies the newest stash by immutable SHA without deleting it', async () => {
  const entry = { selector: 'stash@{0}', sha: 'a'.repeat(40), time: 1, message: 'Demo' }
  vi.spyOn(api, 'gitStashList').mockResolvedValue({ entries: [entry], hasMore: false })
  const action = vi.spyOn(api, 'gitStashAction').mockResolvedValue('Applied')
  expect(await applyPreviousStash('/demo')).toBe(true)
  expect(action).toHaveBeenCalledExactlyOnceWith('/demo', entry.sha, 'apply')
})
it('keeps deletion separate and refuses it when confirmation is cancelled', async () => {
  const entry = { selector: 'stash@{0}', sha: 'a'.repeat(40), time: 1, message: 'Demo' }
  useUi.setState({ confirm: async () => false })
  const action = vi.spyOn(api, 'gitStashAction').mockResolvedValue('Applied')
  expect(await performStashAction('/demo', entry, 'delete')).toBe(false)
  expect(action).not.toHaveBeenCalled()
})
