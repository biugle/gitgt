import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api, type GitTag } from '../lib/ipc'
import { applyLocale, t } from '../i18n'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { GitTagsDialog } from './GitTagsDialog'

it('aligns tag controls, refreshes the list and distinguishes sources only for multiple remotes', async () => {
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
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const confirmations: Parameters<ReturnType<typeof useUi.getState>['confirmWithChoice']>[0][] = []
  useUi.setState({
    confirmWithChoice: async (request) => {
      confirmations.push(request)
      return { confirmed: false, choiceChecked: Boolean(request.choice?.checked) }
    },
  })
  const tags: GitTag[] = [
    { name: 'v1', sha: 'a'.repeat(40), commit: 'a'.repeat(40), kind: 'local' },
    { name: 'v2', sha: 'b'.repeat(40), commit: 'b'.repeat(40), kind: 'remote', remote: 'origin' },
    { name: 'v3', sha: 'c'.repeat(40), commit: 'c'.repeat(40), kind: 'remote', remote: 'backup' },
  ]
  vi.spyOn(api, 'gitRemotes').mockResolvedValue([
    { name: 'origin', url: '/origin.git' },
    { name: 'backup', url: '/backup.git' },
  ])
  const page = vi.spyOn(api, 'gitTagPage').mockResolvedValue({ tags, hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitTagsDialog
          root="/tag-source-test"
          head={'a'.repeat(40)}
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    const tagName = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.graph.tagName')}"]`,
    )!
    expect(tagName.getAttribute('autocapitalize')).toBe('none')
    expect(tagName.getAttribute('autocorrect')).toBe('off')

    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.tags.remove'))!
        .click(),
    )
    await act(async () => vi.waitFor(() => expect(page).toHaveBeenCalledOnce()))

    await act(async () =>
      vi.waitFor(() => expect(host.querySelectorAll('[role="button"]')).toHaveLength(3)),
    )

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!
    const filter = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.repo.refFilter')}"]`,
    )!
    await act(async () => filter.click())
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(menu.textContent).toContain('All')
    expect(menu.textContent).toContain('Local')
    expect(menu.textContent).toContain('Remote')
    const toolbar = filter.parentElement!
    expect(toolbar.firstElementChild?.getAttribute('aria-label')).toBe(t('git.refreshTip'))

    const header = dialog.querySelector<HTMLInputElement>(
      `input[type="checkbox"][aria-label="${t('git.repo.selectLocalRefs')}"]`,
    )!
    await act(async () => header.click())
    const checkbox = (name: string) =>
      dialog.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${name}"]`)!
    expect(checkbox('v1').checked).toBe(true)
    expect(checkbox('v2').checked).toBe(false)
    await act(async () =>
      dialog
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.repo.selectLoaded')}"]`)!
        .click(),
    )
    expect(checkbox('v2').checked).toBe(true)
    expect(checkbox('v3').checked).toBe(true)

    const rows = [...dialog.querySelectorAll<HTMLElement>('[role="button"]')]
    expect(rows[0].textContent).toContain('Local')
    expect(rows[1].textContent).toContain('origin.Remote')
    expect(rows[2].textContent).toContain('backup.Remote')
    expect(dialog.querySelector('[title="v1"]')?.className).not.toContain('font-semibold')
    expect(dialog.querySelector('[title="v2"]')?.className).toContain('font-semibold')
    expect(dialog.querySelector('[title="v2"]')?.className).toContain('text-danger/90')
    expect(dialog.querySelector('[title="v3"]')?.className).toContain('text-danger/90')

    await act(async () => menu.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    const deleteButton = [...dialog.querySelectorAll<HTMLButtonElement>('button')]
      .filter((button) => button.textContent?.trim() === t('git.tags.remove'))
      .at(-1)!
    await act(async () => deleteButton.click())
    expect(confirmations).toHaveLength(1)
    expect(confirmations[0].choice).toMatchObject({
      label: t('git.tags.deleteRemote'),
      checked: false,
      required: true,
      disabled: false,
    })
    expect(confirmations[0].details).toEqual([
      { label: 'v1', tone: 'default' },
      { label: 'origin/v2', tone: 'remote' },
      { label: 'backup/v3', tone: 'remote' },
    ])
    await act(async () =>
      toolbar
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.refreshTip')}"]`)!
        .click(),
    )
    await act(async () => vi.waitFor(() => expect(page).toHaveBeenCalledTimes(2)))
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('offers an explicit remote-tag choice when removing one local tag from its context menu', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  applyLocale('en')
  const initialGit = useGit.getState(),
    initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const tag: GitTag = {
    name: 'v1',
    sha: 'a'.repeat(40),
    commit: 'a'.repeat(40),
    kind: 'local',
  }
  vi.spyOn(api, 'gitRemotes').mockResolvedValue([{ name: 'origin', url: '/origin.git' }])
  const page = vi.spyOn(api, 'gitTagPage').mockResolvedValue({ tags: [tag], hasMore: false })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const deleteTags = vi.spyOn(api, 'gitDeleteTags').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitTagsDialog
          root="/tag-single-delete-test"
          head={tag.sha}
          onClose={() => {}}
          onChanged={() => {}}
        />,
      ),
    )
    await act(async () =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')]
        .find((button) => button.textContent === t('git.tags.remove'))!
        .click(),
    )
    await act(async () => vi.waitFor(() => expect(page).toHaveBeenCalledOnce()))
    await act(async () =>
      vi.waitFor(() => expect(host.querySelectorAll('[role="button"]')).toHaveLength(1)),
    )
    const row = host.querySelector<HTMLElement>('[title="v1"]')!.closest('.grid.h-7')!
    await act(async () =>
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 20, clientY: 20 })),
    )
    const menu = document.querySelector<HTMLElement>('[data-context-menu]')!
    await act(async () => [...menu.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click())

    const dialog = document.querySelector<HTMLElement>(
      `[role="dialog"][aria-label="${t('git.tags.remove')}"]`,
    )!
    expect(dialog.textContent).not.toContain(t('git.currentBranchLabel'))
    expect(dialog.querySelector('[role="list"]')?.textContent).toBe('v1')
    expect([...dialog.querySelectorAll('strong')].some((node) => node.textContent === '1')).toBe(
      true,
    )
    expect(dialog.querySelector('[role="list"]')?.className).toContain('overflow-y-auto')
    const remoteChoice = dialog.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.tags.deleteRemote')}"]`,
    )!
    expect(remoteChoice.checked).toBe(false)
    expect(
      [...dialog.querySelectorAll<HTMLButtonElement>('button')].some(
        (button) => button.textContent === t('common.delete'),
      ),
    ).toBe(true)
    await act(async () =>
      [...dialog.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent === t('common.cancel'))!
        .click(),
    )
    expect(deleteTags).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
