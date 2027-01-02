import { afterEach, expect, it, vi } from 'vitest'
import { Worktrees } from './workspace-worktrees'
import { nativeCall } from './lib/api'
import type { Icon } from './lib/icons'
import { emptyWorkspace } from './lib/workspace'
import { repositoryText } from './repository-copy'
import { enhanceSelects } from './shared/select-control'
let dispose: (() => void) | undefined
vi.mock('./lib/api', () => ({ nativeCall: vi.fn() }))
afterEach(() => {
  dispose?.()
  dispose = undefined
  document.body.replaceChildren()
  vi.resetAllMocks()
})
async function setup(currentBranch: string | null = 'main', includeWorktree = false) {
  const repo = { id: '/repo', root: '/repo', name: 'repo', groupId: 'default', isWorktree: false }
  let form!: HTMLFormElement
  let submit!: (form: HTMLFormElement) => Promise<unknown>
  const actions: { action: () => void }[] = []
  const menus: {
    items: {
      label: string
      action: () => void
      icon?: Icon
      onContext?: () => void
      disabled?: boolean
    }[]
  }[] = []
  const workspace = emptyWorkspace()
  vi.mocked(nativeCall).mockImplementation(async (command) => {
    if (command === 'git_worktree_list')
      return [
        {
          path: '/repo',
          name: 'repo',
          branch: currentBranch ?? '',
          head: 'a'.repeat(40),
          isMain: true,
        },
        ...(includeWorktree
          ? [
              {
                path: '/worktree',
                name: 'linked',
                branch: 'feature',
                head: 'b'.repeat(40),
                isMain: false,
              },
            ]
          : []),
      ] as never
    if (command === 'git_branches')
      return {
        branches: [
          { name: 'main', kind: 'local' },
          { name: 'feature', kind: 'local' },
          { name: 'origin/main', kind: 'remote' },
        ],
      } as never
    return { path: '/worktree', head: 'a'.repeat(40), branch: 'feature' } as never
  })
  const open = vi.fn(async () => {})
  const waitForIdle = vi.fn(async () => {})
  const receiveWorkspace = vi.fn((value: typeof workspace) => {
    Object.assign(workspace, value)
  })
  const host = {
    state: () => workspace,
    activeRoot: () => repo.root,
    disposed: () => false,
    epoch: () => 0,
    groupName: () => 'Default',
    t: (key: Parameters<typeof repositoryText>[1]) => repositoryText('en', key),
    show: (_title: string, body: string, callback: typeof submit) => {
      form = document.createElement('form')
      form.innerHTML = body
      document.body.append(form)
      dispose = enhanceSelects(form)
      submit = callback
      return form
    },
    menu: (
      _title: string,
      items: {
        label: string
        action: () => void
        icon?: Icon
        onContext?: () => void
        disabled?: boolean
      }[],
    ) => {
      menus.push({ items })
      actions.push(...items)
    },
    error: vi.fn(),
    waitForIdle,
    receiveWorkspace,
    open,
  }
  await new Worktrees(host).worktrees(repo)
  actions[0].action()
  await Promise.resolve()
  return {
    form,
    submit,
    currentForm: () => form,
    submitCurrent: (target: HTMLFormElement) => submit(target),
    open,
    actions,
    menus,
    workspace,
    waitForIdle,
    receiveWorkspace,
  }
}
it('marks create-worktree with its dedicated accent menu icon', async () => {
  const { menus } = await setup()
  expect(menus[0].items[0]).toMatchObject({ label: 'Create worktree', icon: 'worktreeCreate' })
})
it('uses a short millisecond timestamp for the default worktree, branch, and folder names', async () => {
  const { form } = await setup()
  const name = form.elements.namedItem('name') as HTMLInputElement
  const branch = form.elements.namedItem('branch') as HTMLInputElement
  const destination = form.elements.namedItem('destination') as HTMLInputElement

  expect(name.value).toMatch(/^repo_\d{17}$/)
  expect(branch.value).toMatch(/^main_\d{17}$/)
  expect(branch.value.slice(-17)).toBe(name.value.slice(-17))
  expect(destination.value).toBe(`/.gitgt-worktrees/repo/${name.value}`)
  expect(destination.readOnly).toBe(true)
})
it('falls back to a portable worktree branch name when the current branch is missing', async () => {
  const { form } = await setup(null)
  const branch = form.elements.namedItem('branch') as HTMLInputElement
  expect(branch.value).toMatch(/^worktree_\d{17}$/)
})
it('blocks nonportable worktree names while keeping the generated path read-only', async () => {
  const { form } = await setup()
  const name = form.elements.namedItem('name') as HTMLInputElement
  const destination = form.elements.namedItem('destination') as HTMLInputElement

  name.value = 'CON'
  name.dispatchEvent(new Event('input'))
  expect(name.validity.customError).toBe(true)
  expect(destination.readOnly).toBe(true)

  name.value = 'safe worktree'
  name.dispatchEvent(new Event('input'))
  expect(name.validity.customError).toBe(false)
  expect(destination.value).toBe('/.gitgt-worktrees/repo/safe worktree')
})
it('creates a new branch from an explicit start point and keeps the proposed destination synchronized', async () => {
  const { form, submit } = await setup()
  const name = form.elements.namedItem('name') as HTMLInputElement
  const branch = form.elements.namedItem('branch') as HTMLInputElement
  const base = form.elements.namedItem('base') as HTMLSelectElement
  const destination = form.elements.namedItem('destination') as HTMLInputElement
  const initialBranch = branch.value
  name.value = 'isolated-work'
  name.dispatchEvent(new Event('input'))
  expect(branch.value).toBe(initialBranch)
  expect(destination.value).toBe('/.gitgt-worktrees/repo/isolated-work')
  base.value = 'refs/remotes/origin/main'
  await submit(form)
  expect(nativeCall).toHaveBeenLastCalledWith(
    'git_worktree_create',
    expect.objectContaining({
      branch: initialBranch,
      createNewBranch: true,
      base: 'refs/remotes/origin/main',
    }),
  )
})
it('keeps the exact typed casing in worktree and new-branch names', async () => {
  const { form, submit, open } = await setup()
  const name = form.elements.namedItem('name') as HTMLInputElement
  const branch = form.elements.namedItem('branch') as HTMLInputElement
  expect(name.getAttribute('autocapitalize')).toBe('none')
  expect(name.getAttribute('autocorrect')).toBe('off')
  expect(branch.getAttribute('autocapitalize')).toBe('none')
  expect(branch.getAttribute('autocorrect')).toBe('off')

  name.value = 'mIxEd Worktree'
  name.dispatchEvent(new Event('input'))
  branch.value = 'feature/ApiV2'
  await submit(form)

  expect(nativeCall).toHaveBeenCalledWith(
    'git_worktree_create',
    expect.objectContaining({ name: 'mIxEd Worktree', branch: 'feature/ApiV2' }),
  )
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'mIxEd Worktree', isWorktree: true }),
  )
})
it('shows only local branches for existing mode and does not send a misleading start point', async () => {
  const { form, submit, open } = await setup()
  const mode = form.elements.namedItem('mode') as HTMLSelectElement
  const existing = form.elements.namedItem('existing') as HTMLSelectElement
  mode.value = 'existing'
  mode.dispatchEvent(new Event('change'))
  await Promise.resolve()
  const trigger = existing
    .closest('.select-control')!
    .querySelector<HTMLButtonElement>('.select-trigger')!
  expect(trigger.disabled).toBe(false)
  trigger.click()
  const option = [...document.querySelectorAll<HTMLElement>('.select-option')].find(
    (item) =>
      item.title === 'feature' &&
      item.closest('.select-menu')?.id === trigger.getAttribute('aria-controls'),
  )!
  option.click()
  expect(existing.value).toBe('feature')
  expect(form.querySelector<HTMLElement>('[data-base]')?.hidden).toBe(true)
  expect(form.querySelector<HTMLElement>('[data-new]')?.hidden).toBe(true)
  expect([...existing.options].map((option) => option.value)).toEqual(['main', 'feature'])
  existing.value = 'feature'
  await submit(form)
  expect(nativeCall).toHaveBeenLastCalledWith(
    'git_worktree_create',
    expect.objectContaining({
      branch: 'feature',
      createNewBranch: false,
      base: null,
    }),
  )
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ isWorktree: true, parentRoot: '/repo' }),
  )
  mode.value = 'new'
  mode.dispatchEvent(new Event('change'))
  await Promise.resolve()
  expect(form.querySelector<HTMLElement>('[data-base]')?.hidden).toBe(false)
  expect(trigger.disabled).toBe(true)
  const base = form.elements.namedItem('base') as HTMLSelectElement
  expect([...base.options].map((option) => option.value)).toEqual([
    'HEAD',
    'refs/heads/main',
    'refs/heads/feature',
    'refs/remotes/origin/main',
    '__commit',
  ])
})

it.each([
  ['Delete', false],
  ['Force delete', true],
] as const)(
  'closes and forgets linked tab and recent records after confirmed %s',
  async (label, force) => {
    const { menus, currentForm, submitCurrent, workspace, waitForIdle, receiveWorkspace } =
      await setup('main', true)
    workspace.tabs.push({
      id: '/worktree',
      root: '/worktree',
      name: 'linked',
      groupId: 'default',
      isWorktree: true,
    })
    workspace.recent.push({
      id: '/worktree',
      root: '/worktree',
      name: 'linked',
      groupId: 'default',
      isWorktree: true,
      openedAt: 1,
    })
    menus[0].items[2].onContext?.()
    const deletion = menus[1].items.find((item) => item.label === label)!
    expect(deletion.disabled).toBe(false)
    deletion.action()
    await Promise.resolve()

    await submitCurrent(currentForm())

    expect(nativeCall).toHaveBeenCalledWith('git_worktree_remove', {
      root: '/repo',
      path: '/worktree',
      expectedHead: 'b'.repeat(40),
      force,
    })
    expect(waitForIdle).toHaveBeenCalledOnce()
    expect(receiveWorkspace).toHaveBeenCalledOnce()
    expect(workspace.recent).toEqual([])
    expect(workspace.tabs).toEqual([])
  },
)

it.each([
  ['git.removalLocalFiles', '工作树本地文件'],
  ['git.branchDirty', '工作树有改动'],
  ['git.operationInProgress', '操作进行中'],
  ['git.worktreeStillOpen', '工作树内仍有打开的项目'],
  ['git.worktreeLocked', '工作树锁定说明'],
  ['git.worktreeStale', '工作树失效说明'],
  ['git.graphChanged', '工作树状态已更改'],
] as const)(
  'explains %s without retrying worktree removal or dropping the tab',
  async (code, key) => {
    const { menus, currentForm, submitCurrent, workspace, receiveWorkspace } = await setup(
      'main',
      true,
    )
    workspace.tabs.push({
      id: '/worktree',
      root: '/worktree',
      name: 'linked',
      groupId: 'default',
      isWorktree: true,
    })
    menus[0].items[2].onContext?.()
    menus[1].items.find((item) => item.label === 'Delete')!.action()
    vi.mocked(nativeCall).mockRejectedValueOnce({ code, params: {} })
    await expect(submitCurrent(currentForm())).rejects.toThrow(repositoryText('en', key))
    expect(
      vi.mocked(nativeCall).mock.calls.filter(([command]) => command === 'git_worktree_remove'),
    ).toEqual([
      ['git_worktree_remove', expect.objectContaining({ path: '/worktree', force: false })],
    ])
    expect(receiveWorkspace).not.toHaveBeenCalled()
    expect(workspace.tabs.some((tab) => tab.root === '/worktree')).toBe(true)
  },
)

it.each(['Delete', 'Force delete'])(
  'keeps the original tab and selection on failed %s',
  async (label) => {
    const { menus, currentForm, submitCurrent, workspace, open } = await setup('main', true)
    workspace.tabs.push({
      id: '/worktree',
      root: '/worktree',
      name: 'linked',
      groupId: 'default',
      isWorktree: true,
    })
    vi.mocked(nativeCall).mockImplementation(async (command) => {
      if (command === 'git_worktree_list')
        return [
          { path: '/repo', branch: 'main', head: 'a'.repeat(40), isMain: true },
          { path: '/worktree', branch: 'feature', head: 'b'.repeat(40), isMain: false },
        ] as never
      if (command === 'git_worktree_remove') throw new Error('Worktree has local changes')
      return undefined as never
    })
    menus[0].items[2].onContext?.()
    const deletion = menus[1].items.find((item) => item.label === label)!
    expect(deletion.disabled).toBe(false)
    deletion.action()
    await Promise.resolve()

    await expect(submitCurrent(currentForm())).rejects.toThrow('Worktree has local changes')
    expect(open).not.toHaveBeenCalled()
    expect(workspace.tabs.some((tab) => tab.root === '/worktree')).toBe(true)
  },
)

it('checks merged worktrees before confirmation and never forces the batch', async () => {
  const { menus, submitCurrent, currentForm } = await setup('main', true)
  const cleanup = menus[0].items[1]
  expect(cleanup.icon).toBe('worktreeClear')
  const head = 'b'.repeat(40)
  const base = { base: 'main', head: 'a'.repeat(40) }
  vi.mocked(nativeCall).mockResolvedValueOnce({
    ...base,
    items: [{ branch: 'feature', path: '/worktree', head }],
  } as never)
  await cleanup.action()
  await vi.waitFor(() => expect(currentForm().textContent).toContain('/worktree'))
  expect(nativeCall).not.toHaveBeenCalledWith('git_worktree_remove', expect.anything())
  await submitCurrent(currentForm())
  expect(nativeCall).toHaveBeenCalledWith('git_worktree_remove', {
    root: '/repo',
    path: '/worktree',
    expectedHead: head,
    force: false,
    merged: { ...base, branch: 'feature' },
  })
})

it('offers lock on the context menu and refreshes after Git accepts the lock', async () => {
  const { menus } = await setup('main', true)
  menus[0].items[2].onContext?.()
  const lock = menus[1].items.find((item) => item.icon === 'worktreeLock')!
  vi.mocked(nativeCall)
    .mockResolvedValueOnce(undefined as never)
    .mockResolvedValueOnce([
      { path: '/repo', isMain: true },
      { path: '/worktree', branch: 'feature', head: 'b'.repeat(40), locked: true },
    ] as never)
  lock.action()
  await vi.waitFor(() => expect(menus[2]?.items[2].icon).toBe('worktreeLock'))
  expect(nativeCall).toHaveBeenCalledWith('git_worktree_lock', {
    root: '/repo',
    path: '/worktree',
    expectedHead: 'b'.repeat(40),
    locked: true,
  })
  menus[2].items[2].onContext?.()
  expect(menus[3].items.find((item) => item.icon === 'worktreeUnlock')?.label).toBe(
    'Unlock worktree',
  )
  for (const label of ['Delete', 'Force delete'])
    expect(menus[3].items.find((item) => item.label === label)?.disabled).toBe(true)
})
