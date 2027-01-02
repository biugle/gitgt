import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GitHistoryDialogs } from './GitHistoryDialogs'
import { api, type GitFile, type GitGraphCommit, type GitRebasePlan } from '../lib/ipc'
import { t } from '../i18n'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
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
  useWorkspace.setState({ activeRootId: null })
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
async function clickButton(matcher: RegExp) {
  const button = [...host.querySelectorAll('button')].find((item) =>
    matcher.test(item.textContent ?? ''),
  )
  if (!button) throw new Error(`Missing button: ${matcher}`)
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

async function renderInteractive(files: GitFile[] = []) {
  const ids = ['a', 'b', 'c'].map((char) => char.repeat(40))
  const plan: GitRebasePlan = {
    root: '/repo',
    gitdir: '/repo/.git',
    head: ids[2],
    branch: 'main',
    base: '0'.repeat(40),
    order: ids,
    entries: ids.map((sha, index) => ({
      sha,
      subject: ['oldest', 'middle', 'newest'][index],
      parents: [index === 0 ? '0'.repeat(40) : ids[index - 1]],
      time: index + 1,
      action: 'pick' as const,
      message: null,
      segment: 0,
    })),
  }
  vi.spyOn(api, 'gitRebasePlan').mockResolvedValue(plan)
  vi.spyOn(api, 'gitRebaseMessage').mockResolvedValue('Middle full message')
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files, hasMore: false })
  vi.spyOn(api, 'gitGraphDiff').mockResolvedValue({ patch: '', binary: false, truncated: false })
  await act(async () =>
    renderer.render(
      <GitHistoryDialogs
        dialog={{ root: '/repo', commit, head: ids[2], branch: 'main', action: 'interactive' }}
        onClose={() => {}}
        onChanged={() => {}}
      />,
    ),
  )
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
  return plan
}

it('opens the same path at each selected rebase revision instead of the working copy', async () => {
  useWorkspace.setState({ activeRootId: '/repo' })
  vi.spyOn(api, 'gitFileExists').mockResolvedValue(true)
  const dispatch = vi.spyOn(window, 'dispatchEvent')
  const rel = 'src/example.ts'
  const plan = await renderInteractive([{ path: rel, status: 'M' }])
  for (const entry of [...plan.entries].reverse()) {
    const row = [...host.querySelectorAll<HTMLElement>('[role="row"]')].find((item) =>
      item.textContent?.includes(entry.subject),
    )!
    await act(async () => row.click())
    expect(api.gitGraphDiff).toHaveBeenLastCalledWith(
      plan.root,
      expect.any(String),
      entry.sha,
      entry.parents[0],
      rel,
      false,
      false,
    )
    const file = host.querySelector(`[role="listitem"][title="${rel}"]`)!
    await act(async () => file.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })))
    const open = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (button) => button.textContent?.trim() === t('git.openWith'),
    )!
    await act(async () => open.click())
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'gitgt:file-tool',
        detail: { root: plan.root, rel, revision: entry.sha, staged: false, action: 'open-with' },
      }),
    )
  }
})

it('lists commits newest-first without a Select column and edits commit or squash messages by double-click', async () => {
  await renderInteractive()
  expect(host.querySelectorAll('[data-rebase-header] > span')).toHaveLength(4)
  const rows = [...host.querySelectorAll('[role="row"]')]
  expect(rows.map((row) => row.querySelector('span.truncate')?.textContent?.trim())).toEqual([
    'newest',
    'middle',
    'oldest',
  ])
  const middle = rows.find((row) => row.textContent?.includes('middle'))!
  await act(async () => middle.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(middle.getAttribute('aria-selected')).toBe('true')
  await act(async () => {
    middle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
    await Promise.resolve()
  })
  expect(host.querySelector('textarea')?.value).toBe('Middle full message')
  await clickButton(/Cancel/)

  await clickButton(/Squash with previous commit/)
  const group = host.querySelector('button[aria-expanded]')?.closest('[role="row"]')
  expect(group).not.toBeNull()
  await act(async () =>
    group!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 })),
  )

  const textarea = host.querySelector('textarea')!
  expect(textarea.value).toBe(
    'newest (+1 squashed commits)\n\nSquashed commits:\n[bbbbbbbbbb] middle',
  )
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      textarea,
      'Release summary\n\nCustom body',
    )
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await clickButton(/Save/)
  await clickButton(/Edit message/)
  expect(host.querySelector('textarea')!.value).toBe('Release summary\n\nCustom body')
})
