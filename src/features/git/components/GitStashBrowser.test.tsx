import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api, type GitStashEntry } from '../lib/ipc'
import { applyLocale, t } from '../i18n'
import { useGit } from '../store/git'
import { GitStashBrowser } from './GitStashBrowser'

const setup = async (entries: GitStashEntry[], initialSelection?: string) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  vi.spyOn(api, 'gitStashList').mockResolvedValue({ entries, hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(api, 'gitGraphDetail').mockResolvedValue({
    sha: 'a'.repeat(40),
    parents: [],
    subject: 'saved work',
    author: 'Author',
    email: 'author@example.com',
    time: 1,
    authorTime: 1,
    committer: 'Stash committer',
    committerEmail: 'stash@example.invalid',
    body: '',
    labels: [],
    labelsTruncated: false,
  })
  vi.spyOn(api, 'gitGraphFiles').mockResolvedValue({ files: [], hasMore: false })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  await act(async () =>
    renderer.render(
      <GitStashBrowser
        root="/stash-selection-test"
        initialSelection={initialSelection}
        onClose={() => {}}
      />,
    ),
  )
  await act(async () => vi.waitFor(() => expect(api.gitStashList).toHaveBeenCalledOnce()))
  return {
    host,
    renderer,
    restore: async () => {
      await act(async () => renderer.unmount())
      host.remove()
      useGit.setState(initial, true)
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    },
  }
}

it('selects the first stash by default and places clear in the header', async () => {
  const entries: GitStashEntry[] = [
    {
      selector: 'stash@{0}',
      sha: 'a'.repeat(40),
      time: 1,
      message: 'saved work',
    },
    {
      selector: 'stash@{1}',
      sha: 'b'.repeat(40),
      time: 2,
      message: 'another saved change',
    },
  ]
  const { host, restore } = await setup(entries)
  try {
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.textContent).toContain('Stash committer <stash@example.invalid>')
    expect(dialog.textContent).not.toContain(t('git.graph.commitDate'))
    const apply = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === t('git.stash.apply'),
    )!
    expect(apply.disabled).toBe(false)
    expect(
      [...dialog.querySelectorAll<HTMLElement>('[role="radio"]')].map((item) =>
        item.getAttribute('aria-checked'),
      ),
    ).toEqual(['true', 'false'])

    const header = dialog.firstElementChild!
    const clear = header.querySelector<HTMLButtonElement>(`button[title="${t('git.clearStash')}"]`)!
    const close = header.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('common.close')}"]`,
    )!
    expect(clear.disabled).toBe(false)
    expect(clear.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const previous = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === t('git.stash.previous'),
    )!
    expect(previous.compareDocumentPosition(apply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await act(async () => dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1].click())
    expect(apply.disabled).toBe(false)
    expect(
      [...dialog.querySelectorAll<HTMLElement>('[role="radio"]')].map((item) =>
        item.getAttribute('aria-checked'),
      ),
    ).toEqual(['false', 'true'])
  } finally {
    await restore()
  }
})

it('selects the requested stash when opened from a stash row', async () => {
  const entries: GitStashEntry[] = [
    {
      selector: 'stash@{0}',
      sha: 'a'.repeat(40),
      time: 1,
      message: 'saved work',
    },
    {
      selector: 'stash@{1}',
      sha: 'b'.repeat(40),
      time: 2,
      message: 'another saved change',
    },
  ]
  const { host, restore } = await setup(entries, entries[1].sha)
  try {
    await act(async () =>
      vi.waitFor(() =>
        expect(
          [...host.querySelectorAll<HTMLElement>('[role="radio"]')].map((item) =>
            item.getAttribute('aria-checked'),
          ),
        ).toEqual(['false', 'true']),
      ),
    )
  } finally {
    await restore()
  }
})

it('keeps stash actions disabled when the list is empty', async () => {
  const { host, restore } = await setup([])
  try {
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    const clear = dialog.querySelector<HTMLButtonElement>(`button[title="${t('git.clearStash')}"]`)!
    const apply = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === t('git.stash.apply'),
    )!
    expect(clear.disabled).toBe(true)
    expect(apply.disabled).toBe(true)
  } finally {
    await restore()
  }
})
