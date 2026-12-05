import { api as shellApi, native } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import type { Repository, Workspace } from './lib/workspace'
import { removeGroup, WORKSPACE_LIMITS } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
import type { Key } from './i18n'
import type { ShellMenuItem } from './shell-menu'
import { writeClipboard } from './lib/clipboard'
import { openRepositoryDirectory, openRepositoryTerminal } from './lib/repository-tools'
type Host = {
  state: () => Workspace
  t: (key: RepositoryKey) => string
  common: (key: Key) => string
  groupName: (id: string) => string
  moveTab: (id: string, group: string, before?: string) => Promise<void>
  save: (state: Workspace) => Promise<void>
  open: (repo: Repository) => Promise<void>
  closeTab: (id: string) => Promise<void>
  closeTabs: (id: string, side: 'other' | 'left' | 'right') => Promise<void>
  error: (error: unknown) => void
  receiveWorkspace: (state: Workspace) => void
  render: () => void
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
  ) => HTMLFormElement
  menu: (title: string, items: ShellMenuItem[]) => void
}
export function renderGroupMenu(
  id: string,
  host: Pick<Host, 'state' | 't' | 'groupName' | 'save' | 'show' | 'menu' | 'error'> & {
    editGroup: (id: string) => void
  },
) {
  const reorder = (offset: number) => {
    const groups = [...host.state().groups]
    const from = groups.findIndex((group) => group.id === id),
      to = from + offset
    if (to < 0 || to >= groups.length) return
    ;[groups[from], groups[to]] = [groups[to], groups[from]]
    void host.save({ ...host.state(), groups })
  }
  const group = host.state().groups.find((group) => group.id === id)
  const projects = host.state().tabs.filter((repo) => repo.groupId === id)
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
    { label: host.t('重命名'), action: () => host.editGroup(id) },
    tools('打开项目文件夹', openRepositoryDirectory),
    tools('打开终端', openRepositoryTerminal),
    { label: host.t('移到左边'), action: () => reorder(-1) },
    { label: host.t('移到右边'), action: () => reorder(1) },
    ...(id === 'default'
      ? []
      : [
          {
            label: host.t('删除分组'),
            action: () =>
              host.show(
                host.t('删除分组'),
                `<p>${h(host.t('删除分组说明'))}</p>`,
                () => host.save(removeGroup(host.state(), id)),
                host.t('删除'),
              ),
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
  const groupItems = host.state().groups.map((g) => ({
    label: host.groupName(g.id),
    disabled: repo.groupId === g.id,
    action: () => {
      void host.moveTab(repo.id, g.id)
    },
  }))
  const shift = (offset: number) => {
    const list = host
      .state()
      .tabs.filter((r) => r.groupId === repo.groupId && Boolean(r.pinned) === Boolean(repo.pinned))
    const index = list.findIndex((r) => r.id === repo.id)
    const target = index + offset
    if (target < 0 || target >= list.length) return
    const before = offset < 0 ? list[target].id : list[target + 1]?.id
    void host.moveTab(repo.id, repo.groupId, before)
  }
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
        ]),
    { label: host.t('打开'), action: () => void host.open(repo), disabled: !native },
    {
      label: host.t('新窗口打开'),
      action: () =>
        void shellApi.newRepositoryWindow(repo.root).catch((error) => host.error(error)),
      disabled: !native,
    },
    ...(recent
      ? []
      : [
          {
            label: host.t('复制项目路径'),
            action: () => void writeClipboard(repo.root).catch((error) => host.error(error)),
          },
          {
            label: host.t('打开项目文件夹'),
            disabled: !native,
            action: () =>
              void openRepositoryDirectory(repo.root).catch((error) => host.error(error)),
          },
          {
            label: host.t('打开终端'),
            disabled: !native,
            action: () =>
              void openRepositoryTerminal(repo.root).catch((error) => host.error(error)),
          },
        ]),
    {
      label: host.t('重命名'),
      action: () =>
        host.show(
          host.t('重命名'),
          `<label>${h(host.t('名称'))}<input name="name" required maxlength="100" class="text-input" value="${h(repo.name)}"></label>`,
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
    {
      label: host.t('删除项目'),
      disabled: !native,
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
    { label: host.t('移至分组'), action: () => {}, children: groupItems },
    ...(recent
      ? [
          {
            label: host.t('从最近移除'),
            action: () =>
              void host.save({
                ...host.state(),
                recent: host.state().recent.filter((r) => r.id !== repo.id),
              }),
          },
        ]
      : [
          { label: host.t('移到左边'), action: () => shift(-1) },
          { label: host.t('移到右边'), action: () => shift(1) },
          { label: host.t('关闭标签'), action: () => void host.closeTab(repo.id) },
          ...(['other', 'left', 'right'] as const).map((side) => ({
            label: host.t(
              side === 'other' ? '关闭其他' : side === 'left' ? '关闭左侧' : '关闭右侧',
            ),
            disabled: !repositoryTabsToClose(host.state(), repo.id, side).length,
            action: () => void host.closeTabs(repo.id, side),
          })),
        ]),
  ])
}

export function renderGroupEditor(
  id: string | undefined,
  host: Pick<Host, 'state' | 't' | 'common' | 'show' | 'save'> & { newId: () => string },
) {
  const current = host.state().groups.find((group) => group.id === id)
  host.show(
    host.t(id ? '重命名' : '新建分组'),
    `<label>${h(host.t('分组名称'))}<input class="text-input" name="name" required maxlength="100" value="${h(current?.name || '')}" autofocus></label>`,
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
