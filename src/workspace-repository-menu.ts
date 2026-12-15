import { api as shellApi, native } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import type { Repository, Workspace } from './lib/workspace'
import { knownRepositories, removeGroup, WORKSPACE_LIMITS } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
import type { Key } from './i18n'
import type { ShellMenuItem } from './shell-menu'
import { writeClipboard } from './lib/clipboard'
import { openRepositoryDirectory, openRepositoryTerminal } from './lib/repository-tools'
import { checkbox } from './views/controls'
type Host = {
  state: () => Workspace
  t: (key: RepositoryKey) => string
  common: (key: Key) => string
  groupName: (id: string) => string
  moveTab: (id: string, group: string, before?: string) => Promise<void>
  reorderTab: (id: string, before?: string) => Promise<void>
  save: (state: Workspace) => Promise<void>
  open: (repo: Repository) => Promise<void>
  removeRepository: (root: string, deleteFiles: boolean) => Promise<Workspace>
  receiveWorkspace: (state: Workspace) => void
  closeGroupTabs: (id: string) => Promise<void>
  closeTab: (id: string) => Promise<void>
  closeTabs: (id: string, side: 'other' | 'left' | 'right') => Promise<void>
  error: (error: unknown) => void
  render: () => void
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    danger?: boolean,
  ) => HTMLFormElement
  menu: (title: string, items: ShellMenuItem[]) => void
}
export function renderGroupMenu(
  id: string,
  host: Pick<
    Host,
    | 'state'
    | 't'
    | 'groupName'
    | 'save'
    | 'show'
    | 'menu'
    | 'error'
    | 'open'
    | 'removeRepository'
    | 'receiveWorkspace'
    | 'closeGroupTabs'
  > & {
    editGroup: (id: string) => void
  },
) {
  const reorder = (offset: number) => {
    const groups = [...host.state().groups]
    const group = groups.find((item) => item.id === id)
    if (!group) return
    const siblings = groups.filter((item) => Boolean(item.pinned) === Boolean(group.pinned))
    const from = siblings.findIndex((item) => item.id === id),
      to = from + offset
    if (to < 0 || to >= siblings.length) return
    ;[siblings[from], siblings[to]] = [siblings[to], siblings[from]]
    let next = 0
    for (let index = 0; index < groups.length; index++)
      if (Boolean(groups[index].pinned) === Boolean(group.pinned)) groups[index] = siblings[next++]
    void host.save({ ...host.state(), groups })
  }
  const group = host.state().groups.find((group) => group.id === id)
  const groupSiblings = host
    .state()
    .groups.filter((item) => Boolean(item.pinned) === Boolean(group?.pinned))
  const groupPosition = groupSiblings.findIndex((item) => item.id === id)
  const projects = host.state().tabs.filter((repo) => repo.groupId === id)
  const knownProjects = knownRepositories(host.state()).filter((repo) => repo.groupId === id)
  const openAllProjects = async () => {
    let slots = WORKSPACE_LIMITS.tabs - host.state().tabs.length
    for (const repo of knownProjects) {
      if (!host.state().tabs.some((tab) => tab.root === repo.root)) {
        if (slots <= 0) {
          host.error(new Error(host.t('打开仓库数量已达上限')))
          return
        }
        slots--
      }
      await host.open(repo)
    }
  }
  const tools = (label: RepositoryKey, open: (root: string) => Promise<void>): ShellMenuItem => ({
    label: host.t(label),
    disabled: !native || !projects.length,
    action: () => {
      if (projects[0]) void open(projects[0].root).catch(host.error)
    },
    ...(projects.length > 1
      ? {
          children: projects.map((repo) => ({
            label: repo.name,
            hint: repo.root,
            action: () => void open(repo.root).catch(host.error),
          })),
        }
      : {}),
  })
  host.menu(host.groupName(id), [
    {
      label: host.t('新窗口打开'),
      action: () => void shellApi.newGroupWindow(id).catch((error) => host.error(error)),
      disabled: !native,
    },
    {
      label: host.t(group?.pinned ? '取消固定' : '固定左侧'),
      action: () =>
        void host.save({
          ...host.state(),
          groups: host
            .state()
            .groups.map((group) => (group.id === id ? { ...group, pinned: !group.pinned } : group)),
        }),
    },
    {
      label: host.t('移到左边'),
      disabled: groupPosition <= 0,
      action: () => reorder(-1),
    },
    {
      label: host.t('移到右边'),
      disabled: groupPosition < 0 || groupPosition >= groupSiblings.length - 1,
      action: () => reorder(1),
    },
    { label: host.t('重命名'), action: () => host.editGroup(id) },
    {
      label: host.t('打开仓库'),
      disabled: !native || !knownProjects.length,
      action: () => {},
      children: [
        {
          label: host.t('打开全部'),
          emphasis: 'accent',
          action: () => void openAllProjects(),
        },
        ...(knownProjects.length
          ? [
              { label: '', separator: true, action: () => {} } satisfies ShellMenuItem,
              ...knownProjects.map((repo) => ({
                label: repo.name,
                hint: repo.root,
                action: () => void host.open(repo),
              })),
            ]
          : []),
      ],
    },
    tools('打开项目文件夹', openRepositoryDirectory),
    tools('打开终端', openRepositoryTerminal),
    ...(id === 'default'
      ? []
      : [
          {
            label: host.t('删除分组'),
            action: () => {
              const form = host.show(
                host.t('删除分组'),
                `<p>${h(host.t('删除分组说明'))}</p><label class="checkbox-label">${checkbox('moveToDefault', 'on', true, host.t('分组项目移至默认分组'))}<span>${h(host.t('分组项目移至默认分组'))}</span></label><label class="checkbox-label danger" data-group-delete-files hidden>${checkbox('deleteFiles', 'on', false, host.t('分组同时删除项目文件夹'))}<span>${h(host.t('分组同时删除项目文件夹'))}</span></label>`,
                async (form) => {
                  if (new FormData(form).has('moveToDefault')) {
                    await host.save(removeGroup(host.state(), id))
                    return
                  }
                  const deleteFiles = new FormData(form).has('deleteFiles')
                  const projects = knownRepositories(host.state()).filter(
                    (repo) => repo.groupId === id,
                  )
                  await host.closeGroupTabs(id)
                  let next = host.state()
                  let removed = 0
                  for (const repo of projects) {
                    try {
                      next = await host.removeRepository(repo.root, deleteFiles)
                      host.receiveWorkspace(next)
                      removed++
                    } catch (error) {
                      const reason = error instanceof Error ? error.message : String(error)
                      throw new Error(
                        `${host.t('分组删除部分失败')} (${removed}/${projects.length})\n${repo.root}\n${reason}`,
                      )
                    }
                  }
                  await host.save(removeGroup(next, id))
                },
                host.t('删除'),
                true,
              )
              const move = form.querySelector<HTMLInputElement>('[name="moveToDefault"]')
              const deleteFiles = form.querySelector<HTMLElement>('[data-group-delete-files]')
              const updateDeleteOption = () => {
                if (deleteFiles) deleteFiles.hidden = Boolean(move?.checked)
              }
              move?.addEventListener('change', updateDeleteOption)
              updateDeleteOption()
            },
            danger: true,
          },
        ]),
  ])
}
export function repositoryTabsToClose(
  state: Workspace,
  id: string,
  side: 'other' | 'left' | 'right',
) {
  const repo = state.tabs.find((tab) => tab.id === id)
  if (!repo) return []
  const tabs = state.tabs
    .filter((tab) => tab.groupId === repo.groupId)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
  const index = tabs.findIndex((tab) => tab.id === id)
  return tabs
    .filter(
      (tab, position) =>
        tab.id !== id &&
        (side === 'other' || (side === 'left' ? position < index : position > index)),
    )
    .map((tab) => tab.id)
}
export function renderRepositoryMenu(repo: Repository, recent: boolean, host: Host) {
  const separator: ShellMenuItem = { label: '', separator: true, action: () => {} }
  const groupItems = host.state().groups.map((g) => ({
    label: host.groupName(g.id),
    disabled: repo.groupId === g.id,
    action: () => {
      void host.moveTab(repo.id, g.id)
    },
  }))
  const siblings = host
    .state()
    .tabs.filter(
      (tab) => tab.groupId === repo.groupId && Boolean(tab.pinned) === Boolean(repo.pinned),
    )
  const position = siblings.findIndex((tab) => tab.id === repo.id)
  const moveLeft = () => {
    const beforeId = siblings[position - 1]?.id
    if (beforeId) void host.reorderTab(repo.id, beforeId)
  }
  const moveRight = () => {
    const beforeId = siblings[position + 2]?.id
    void host.reorderTab(repo.id, beforeId)
  }
  const opens: ShellMenuItem[] = [
    ...(recent
      ? [
          {
            label: host.t('打开'),
            action: () => void host.open(repo),
            disabled: !native,
            emphasis: 'accent' as const,
          },
        ]
      : []),
    {
      label: host.t('新窗口打开'),
      action: () =>
        void shellApi.newRepositoryWindow(repo.root).catch((error) => host.error(error)),
      disabled: !native,
      emphasis: 'accent',
    },
    ...(!recent
      ? [
          {
            label: host.t('打开项目文件夹'),
            disabled: !native,
            action: () =>
              void openRepositoryDirectory(repo.root).catch((error) => host.error(error)),
            emphasis: 'accent' as const,
          },
          {
            label: host.t('打开终端'),
            disabled: !native,
            action: () =>
              void openRepositoryTerminal(repo.root).catch((error) => host.error(error)),
            emphasis: 'accent' as const,
          },
        ]
      : []),
  ]
  host.menu(repo.name, [
    ...(recent
      ? []
      : [
          {
            label: host.t(repo.pinned ? '取消固定' : '固定左侧'),
            action: () =>
              void host.save({
                ...host.state(),
                tabs: host
                  .state()
                  .tabs.map((r) => (r.id === repo.id ? { ...r, pinned: !r.pinned } : r)),
                recent: host
                  .state()
                  .recent.map((r) => (r.root === repo.root ? { ...r, pinned: !repo.pinned } : r)),
              }),
          },
          { label: host.t('移到左边'), disabled: position <= 0, action: moveLeft },
          {
            label: host.t('移到右边'),
            disabled: position < 0 || position >= siblings.length - 1,
            action: moveRight,
          },
          separator,
        ]),
    ...opens,
    separator,
    ...(!recent
      ? [
          {
            label: host.t('复制项目路径'),
            action: () => void writeClipboard(repo.root).catch((error) => host.error(error)),
          },
        ]
      : []),
    {
      label: host.t('重命名'),
      action: () =>
        host.show(
          host.t('重命名'),
          `<label>${h(host.t('名称'))}<input name="name" required maxlength="100" class="text-input" value="${h(repo.name)}" autocapitalize="none" autocorrect="off" spellcheck="false"></label>`,
          async (form) => {
            const name = String(new FormData(form).get('name') || '').trim()
            await host.save({
              ...host.state(),
              tabs: host.state().tabs.map((r) => (r.root === repo.root ? { ...r, name } : r)),
              recent: host.state().recent.map((r) => (r.root === repo.root ? { ...r, name } : r)),
            })
          },
          host.common('应用配置'),
        ),
    },
    { label: host.t('移至分组'), action: () => {}, children: groupItems, emphasis: 'warning' },
    ...(recent
      ? [
          {
            label: host.t('从最近移除'),
            action: () =>
              void host.save({
                ...host.state(),
                recent: host.state().recent.filter((r) => r.id !== repo.id),
              }),
            danger: true,
          },
        ]
      : [
          separator,
          ...(['other', 'left', 'right'] as const).map((side) => ({
            label: host.t(
              side === 'other' ? '关闭其他' : side === 'left' ? '关闭左侧' : '关闭右侧',
            ),
            disabled: !repositoryTabsToClose(host.state(), repo.id, side).length,
            action: () => void host.closeTabs(repo.id, side),
            danger: true,
          })),
        ]),
    separator,
    {
      label: host.t('删除项目'),
      disabled: !native,
      danger: true,
      action: () => {
        void import('./workspace-delete')
          .then(({ deleteRepository }) =>
            deleteRepository(repo, {
              t: host.t,
              show: (...args) => host.show(...args),
              receive: (workspace) => {
                host.receiveWorkspace(workspace)
                host.render()
              },
            }),
          )
          .catch((error) => host.error(error))
      },
    },
  ])
}

export function renderGroupEditor(
  id: string | undefined,
  host: Pick<Host, 'state' | 't' | 'common' | 'show' | 'save'> & { newId: () => string },
) {
  const current = host.state().groups.find((group) => group.id === id)
  host.show(
    host.t(id ? '重命名' : '新建分组'),
    `<label>${h(host.t('分组名称'))}<input class="text-input" name="name" required maxlength="100" value="${h(current?.name || '')}" autofocus autocapitalize="none" autocorrect="off" spellcheck="false"></label>`,
    async (form) => {
      const name = String(new FormData(form).get('name') || '').trim()
      if (!name) return
      const state = host.state()
      if (current)
        await host.save({
          ...state,
          groups: state.groups.map((group) => (group.id === id ? { ...group, name } : group)),
        })
      else {
        if (state.groups.length >= WORKSPACE_LIMITS.groups)
          throw new Error('Maximum group count reached')
        const group = { id: host.newId(), name }
        await host.save({ ...state, groups: [...state.groups, group], activeGroupId: group.id })
      }
    },
    host.common('应用配置'),
  )
}
