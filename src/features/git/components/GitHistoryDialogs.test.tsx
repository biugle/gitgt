import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GitHistoryDialogs } from './GitHistoryDialogs'
import { api, type GitGraphCommit } from '../lib/ipc'
import { useUi } from '../store/ui'
vi.mock('../store/git', () => ({
  commitIdentity: () => null,
  branchMutation: async (_root: string, _action: string, operation: () => Promise<unknown>) => {
    await operation()
    return true
  },
}))
let host: HTMLDivElement, renderer: Root
const commit: GitGraphCommit = {
  sha: 'a'.repeat(40),
  parents: [],
  subject: 'Example',
  author: 'User',
  email: 'user@example.invalid',
  time: 0,
}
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
  vi.spyOn(api, 'gitHistoryAction').mockResolvedValue('')
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => renderer.unmount())
  host.remove()
  useUi.getState().clearTransient()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function render(targets: { name: string; kind: 'local' | 'remote' }[]) {
  vi.spyOn(api, 'gitCheckoutTargets').mockResolvedValue(targets)
  await act(async () =>
    renderer.render(
      <GitHistoryDialogs
        dialog={{ root: '/repo', commit, head: 'b'.repeat(40), branch: 'main', action: 'checkout' }}
        onClose={() => {}}
        onChanged={() => {}}
      />,
    ),
  )
}
async function submit() {
  const button = [...host.querySelectorAll('button')].at(-1)!
  await act(async () => button.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}
it('offers a remote tip with an editable local name and executes after one confirmation dialog', async () => {
  await render([
    { name: 'origin/review', kind: 'remote' },
    { name: 'origin/alternate', kind: 'remote' },
  ])
  const input = host.querySelector('input')!
  expect(input.value).toBe('review')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      'local-review',
    )
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await submit()
  expect(api.gitHistoryAction).toHaveBeenCalledWith(
    '/repo',
    expect.objectContaining({
      action: 'checkout',
      name: 'local-review',
      source: { name: 'origin/review', kind: 'remote' },
    }),
  )
  expect(useUi.getState().confirmReq).toBeNull()
})
it('chooses a matching local tip before a remote and uses detached checkout only without branches', async () => {
  await render([
    { name: 'origin/main', kind: 'remote' },
    { name: 'main', kind: 'local' },
  ])
  expect(host.querySelector('input')).toBeNull()
  await submit()
  expect(api.gitHistoryAction).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({ name: 'main', source: { name: 'main', kind: 'local' } }),
  )
  await act(async () => renderer.unmount())
  renderer = createRoot(host)
  await render([])
  await submit()
  expect(api.gitHistoryAction).toHaveBeenLastCalledWith(
    '/repo',
    expect.objectContaining({ name: '', source: undefined }),
  )
})

it('refuses a stale advertised branch instead of silently proposing detached checkout', async () => {
  vi.spyOn(api, 'gitCheckoutTargets').mockResolvedValue([])
  const close = vi.fn()
  await act(async () =>
    renderer.render(
      <GitHistoryDialogs
        dialog={{
          root: '/repo',
          commit,
          head: 'b'.repeat(40),
          branch: 'main',
          action: 'checkout',
          source: { name: 'origin/review', kind: 'remote' },
        }}
        onClose={close}
        onChanged={() => {}}
      />,
    ),
  )
  expect(close).toHaveBeenCalledOnce()
  expect(api.gitHistoryAction).not.toHaveBeenCalled()
})

it('closes cherry-pick immediately while its mutation continues without a second confirmation', async () => {
  let finish!: (output: string) => void
  vi.mocked(api.gitHistoryAction).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const close = vi.fn(),
    changed = vi.fn()
  await act(async () =>
    renderer.render(
      <GitHistoryDialogs
        dialog={{
          root: '/repo',
          commit,
          head: 'b'.repeat(40),
          branch: 'main',
          action: 'cherry-pick',
        }}
        onClose={close}
        onChanged={changed}
      />,
    ),
  )
  await submit()
  expect(close).toHaveBeenCalledOnce()
  expect(changed).not.toHaveBeenCalled()
  expect(useUi.getState().confirmReq).toBeNull()
  await act(async () => finish(''))
  expect(changed).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})
