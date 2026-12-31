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
import { icon } from './lib/icons'
import {
  bindFolderDeletionConfirmation,
  folderDeletionOption,
  projectTooltipAttributes,
} from './workspace-delete'

function groupProjectCount(projects: Repository[]) {
  return `<span class="group-manager-count cursor-pointer" aria-label="${projects.length}" ${projectTooltipAttributes(projects)}>${projects.length}</span>`
}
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
  closeRepositories?: (roots: string[]) => Promise<void>
  confirmFolderDeletion?: (repositories: Repository[]) => Promise<boolean>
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
    | 'closeRepositories'
    | 'confirmFolderDeletion'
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
              let ensureFolderConfirmation: (
                targets?: Repository[],
              ) => Promise<boolean> = async () => false
              const form = host.show(
                host.t('删除分组'),
                `<p>${h(host.t('删除分组说明'))}</p><label class="checkbox-label">${checkbox('moveToDefault', 'on', true, host.t('分组项目移至默认分组'))}<span>${h(host.t('分组项目移至默认分组'))}</span></label>`,
                async (form) => {
                  if (new FormData(form).has('moveToDefault')) {
                    await host.save(removeGroup(host.state(), id))
                    return
                  }
                  const deleteFiles = new FormData(form).has('deleteFiles')
                  const projects = knownRepositories(host.state()).filter(
                    (repo) => repo.groupId === id,
                  )
                  if (deleteFiles && !(await ensureFolderConfirmation(projects))) return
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
              const deleteFilesOption = folderDeletionOption(host.t('分组同时删除项目文件夹'))
              deleteFilesOption.dataset.groupDeleteFiles = ''
              deleteFilesOption.hidden = true
              form
                .closest('dialog')
                ?.querySelector('.dialog-actions [data-cancel]')
                ?.before(deleteFilesOption)
              const move = form.querySelector<HTMLInputElement>('[name="moveToDefault"]')
              const deleteFiles = form.querySelector<HTMLElement>('[data-group-delete-files]')
              const deleteFilesInput = form.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
              if (host.confirmFolderDeletion)
                ensureFolderConfirmation = bindFolderDeletionConfirmation(
                  form,
                  deleteFilesInput,
                  () => knownRepositories(host.state()).filter((repo) => repo.groupId === id),
                  host.confirmFolderDeletion,
                )
              const updateDeleteOption = () => {
                if (deleteFiles) deleteFiles.hidden = Boolean(move?.checked)
                if (move?.checked && deleteFilesInput.checked) {
                  deleteFilesInput.checked = false
                  deleteFilesInput.dispatchEvent(new Event('change', { bubbles: true }))
                }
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
            label: host.t('复制项目名称'),
            action: () => void writeClipboard(repo.name).catch((error) => host.error(error)),
          },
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
              removeRepository: (root, deleteFiles) => host.removeRepository(root, deleteFiles),
              closeRepositories: (roots) => host.closeRepositories?.(roots) ?? Promise.resolve(),
              confirmFolderDeletion: (repositories) =>
                host.confirmFolderDeletion?.(repositories) ?? Promise.resolve(false),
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

export function renderGroupManager(host: {
  remoteGroups?: { id: string; name: string }[]
  manageRemote?: (id: string) => void
  state: () => Workspace
  t: (key: RepositoryKey) => string
  common: (key: Key) => string
  groupName: (id: string) => string
  show: Host['show']
  save: Host['save']
  removeRepository: Host['removeRepository']
  receiveWorkspace: Host['receiveWorkspace']
  closeRepositories: (roots: string[]) => Promise<void>
  confirmFolderDeletion: (repositories: Repository[]) => Promise<boolean>
  editGroup: () => void
  newId: () => string
  render: () => void
}) {
  const state = host.state()
  const selected = new Set<string>()
  const selectionCheckbox = (id: string, label: string, disabled: boolean) => {
    const control = checkbox('selectedGroups', id, false, label)
    return disabled
      ? control.replace(
          'type="checkbox"',
          `type="checkbox" disabled title="${h(host.t('默认分组不能删除'))}"`,
        )
      : control
  }
  const groups = state.groups.filter((group) => group.id !== 'default')
  const form = host.show(
    host.t('分组管理'),
    `<div class="group-manager-list" role="list">${state.groups
      .map((group) => {
        const protectedGroup = group.id === 'default'
        const projects = knownRepositories(state).filter((repo) => repo.groupId === group.id)
        return `<div class="group-manager-row" role="listitem"><label class="group-manager-choice" title="${h(host.groupName(group.id))}">${selectionCheckbox(group.id, host.groupName(group.id), protectedGroup)}<span class="group-manager-name">${h(host.groupName(group.id))}</span></label>${groupProjectCount(projects)}</div>`
      })
      .join('')}</div>`,
    async () => {},
    host.common('关闭'),
  )
  const dialog = form.closest('dialog')!
  dialog.classList.add('group-manager-dialog')
  const originalHeading = form.querySelector('h2')!
  const header = document.createElement('header')
  header.className = 'group-manager-header'
  const heading = document.createElement('h2')
  heading.className = 'group-manager-title'
  heading.innerHTML = `${icon('groupManage', 17)}<span>${h(host.t('分组管理'))}</span>`
  const selectAll = document.createElement('button')
  selectAll.type = 'button'
  selectAll.className = 'icon-button group-manager-select-all'
  selectAll.dataset.selectAllGroups = ''
  selectAll.setAttribute('aria-label', host.t('全选'))
  selectAll.setAttribute('aria-pressed', 'false')
  selectAll.title = host.t('全选')
  selectAll.innerHTML = icon('listCheck', 15)
  heading.append(selectAll)
  const headerActions = document.createElement('div')
  headerActions.className = 'group-manager-header-actions'
  const createGroup = document.createElement('button')
  createGroup.type = 'button'
  createGroup.className = 'button secondary group-manager-new'
  createGroup.dataset.createGroup = ''
  createGroup.textContent = host.t('新建分组')
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'icon-button'
  close.setAttribute('aria-label', host.common('关闭'))
  close.title = host.common('关闭')
  close.innerHTML = icon('close', 14)
  close.addEventListener('click', () =>
    form.querySelector<HTMLButtonElement>('[data-cancel]')?.click(),
  )
  headerActions.append(createGroup, close)
  header.append(heading, headerActions)
  originalHeading.replaceWith(header)
  form.querySelector<HTMLButtonElement>('button[type="submit"]')!.hidden = true
  const list = form.querySelector<HTMLElement>('.group-manager-list')!
  // Remote entries use their own selection editor. Never include them in local deletion.
  for (const group of host.remoteGroups ?? []) {
    const row = document.createElement('button')
    row.type = 'button'
    row.className = 'group-manager-row hosted-manager'
    row.title = group.name
    row.innerHTML = `<span class="group-manager-choice">${icon('cloud', 15)}<span class="group-manager-name">${h(group.name)}</span></span><span>${h(host.t('展示列表'))}</span>`
    row.onclick = () => host.manageRemote?.(group.id)
    list.append(row)
  }
  const deleteButton = document.createElement('button')
  deleteButton.type = 'button'
  deleteButton.className = 'button danger group-manager-delete'
  deleteButton.dataset.deleteGroups = ''
  deleteButton.hidden = true
  deleteButton.textContent = host.t('删除')
  const footer = form.querySelector<HTMLElement>('.dialog-actions')!
  footer.prepend(deleteButton)
  const updateSelection = () => {
    selected.clear()
    form.querySelectorAll<HTMLInputElement>('[name="selectedGroups"]:checked').forEach((input) => {
      if (input.value !== 'default') selected.add(input.value)
    })
    deleteButton.hidden = selected.size === 0
    deleteButton.textContent = `${host.t('删除')} (${selected.size})`
    const allSelected = groups.length > 0 && groups.every((group) => selected.has(group.id))
    const selectLabel = allSelected ? host.t('取消全选') : host.t('全选')
    selectAll.disabled = groups.length === 0
    selectAll.setAttribute('aria-pressed', String(allSelected))
    selectAll.setAttribute('aria-label', selectLabel)
    selectAll.title = selectLabel
  }
  list.addEventListener('change', updateSelection)
  selectAll.addEventListener('click', () => {
    const allSelected = groups.length > 0 && groups.every((group) => selected.has(group.id))
    list.querySelectorAll<HTMLInputElement>('[name="selectedGroups"]').forEach((input) => {
      if (input.value !== 'default') input.checked = !allSelected
    })
    updateSelection()
  })
  createGroup.addEventListener('click', () => host.editGroup())
  deleteButton.addEventListener('click', () => {
    const current = host.state()
    const groups = current.groups.filter(
      (group) => selected.has(group.id) && group.id !== 'default',
    )
    if (!groups.length) return
    const groupIds = new Set(groups.map((group) => group.id))
    const projects = knownRepositories(current).filter((repo) => groupIds.has(repo.groupId))
    let ensureFolderConfirmation: (targets?: Repository[]) => Promise<boolean> = async () => false
    const confirmForm = host.show(
      host.t('删除分组'),
      `<p>${h(host.t('删除分组说明'))}</p><div class="bulk-confirm-list bulk-group-confirm-list" role="list">${groups
        .map((group) => {
          const groupProjects = projects.filter((repo) => repo.groupId === group.id)
          return `<div class="bulk-confirm-row bulk-group-confirm-row" role="listitem"><strong class="emphasis-accent" title="${h(host.groupName(group.id))}">${h(host.groupName(group.id))}</strong>${groupProjectCount(groupProjects)}</div>`
        })
        .join(
          '',
        )}</div><label class="checkbox-label">${checkbox('moveToDefault', 'on', true, host.t('分组项目移至默认分组'))}<span>${h(host.t('分组项目移至默认分组'))}</span></label>`,
      async (confirmation) => {
        const fresh = host.state()
        const freshGroups = fresh.groups.filter(
          (group) => groupIds.has(group.id) && group.id !== 'default',
        )
        if (!freshGroups.length) return
        const moveToDefault = new FormData(confirmation).has('moveToDefault')
        if (moveToDefault) {
          const next = freshGroups.reduce(
            (workspace, group) => removeGroup(workspace, group.id),
            fresh,
          )
          await host.save(next)
          host.render()
          return
        }
        const freshIds = new Set(freshGroups.map((group) => group.id))
        const freshProjects = knownRepositories(fresh).filter((repo) => freshIds.has(repo.groupId))
        const deleteFiles = new FormData(confirmation).has('deleteFiles')
        if (deleteFiles && !(await ensureFolderConfirmation(freshProjects))) return
        await host.closeRepositories(freshProjects.map((repo) => repo.root))
        let next = host.state()
        let removed = 0
        for (const repo of freshProjects) {
          try {
            next = await host.removeRepository(repo.root, deleteFiles)
            host.receiveWorkspace(next)
            removed++
          } catch (error) {
            const reason = error instanceof Error ? error.message : String(error)
            throw new Error(
              `${host.t('分组删除部分失败')} (${removed}/${freshProjects.length})\n${repo.root}\n${reason}`,
            )
          }
        }
        next = freshGroups.reduce(
          (workspace, group) => removeGroup(workspace, group.id),
          host.state(),
        )
        await host.save(next)
        host.render()
      },
      host.t('删除'),
      true,
    )
    const actions = confirmForm.querySelector('.dialog-actions')
    const cancel = actions?.querySelector('[data-cancel]')
    const deleteFilesOption = folderDeletionOption(host.t('分组同时删除项目文件夹'))
    deleteFilesOption.hidden = true
    deleteFilesOption.classList.add('bulk-delete-files-option')
    cancel?.before(deleteFilesOption)
    const deleteFilesInput =
      deleteFilesOption.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
    ensureFolderConfirmation = bindFolderDeletionConfirmation(
      confirmForm,
      deleteFilesInput,
      () => {
        const latest = host.state()
        const ids = new Set(
          latest.groups
            .filter((group) => groupIds.has(group.id) && group.id !== 'default')
            .map((group) => group.id),
        )
        return knownRepositories(latest).filter((repo) => ids.has(repo.groupId))
      },
      host.confirmFolderDeletion,
    )
    const moveToDefault = confirmForm.querySelector<HTMLInputElement>('[name="moveToDefault"]')
    const updateDeleteFilesOption = () => {
      deleteFilesOption.hidden = Boolean(moveToDefault?.checked)
      if (moveToDefault?.checked && deleteFilesInput.checked) {
        deleteFilesInput.checked = false
        deleteFilesInput.dispatchEvent(new Event('change', { bubbles: true }))
      }
    }
    moveToDefault?.addEventListener('change', updateDeleteFilesOption)
    updateDeleteFilesOption()
  })
}
