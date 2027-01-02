import { api as shellApi, native, nativeCall, type AppInfo } from './lib/api'
import { escapeHtml, type Locale } from './lib/settings'
import { icon } from './lib/icons'
import {
  emptyWorkspace,
  knownRepositories,
  lastUsedOpenRepository,
  moveRepository,
  normalizeWorkspace,
  reorderRepository,
  rememberRepository,
  type Repository,
  type Workspace,
} from './lib/workspace'
import { repositoryText, type RepositoryKey } from './repository-copy'
import { translate, type Key } from './i18n'
import { presentDialog } from './shared/dialog'
import { sanitizeGitText } from './lib/redact'
import { enhanceSelects } from './shared/lazy-select'
import { type PopupAnchor } from './shared/popup'
import { recordCapturedError } from './lib/error-log-api'
import { hasEditor, requestEditorClose } from './features/editor/guard'
import type { HostedState } from './features/hosted/api'
import type { HostedShell } from './hosted-shell'
import type { UpdateIdleWaiter } from './workspace-install-idle'

type RepositoryInfo = { root: string; name: string; isWorktree: boolean; parentRoot?: string }
export class UpdatePreparationBlockedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UpdatePreparationBlockedError'
  }
}
type ShellOptions = {
  presentation?: () => {
    fontSize: number
    graphDensity: unknown
    gitSyntaxHighlight?: boolean
    builtinTextEditor?: boolean
    showFileEncoding?: boolean
  }
  locale: () => Locale
  info: () => AppInfo
  render: () => void
  save: (state: Workspace, before: Workspace) => Promise<boolean>
  navigate: (page: 'welcome' | 'repository' | 'settings' | 'hosted') => void
}
const h = escapeHtml
export class WorkspaceShell {
  state = emptyWorkspace()
  private persisted = emptyWorkspace()
  activeRoot: string | null = null
  private grants = new Set<string>()
  private dialog?: HTMLDialogElement
  private parentMenus: { dialog: HTMLDialogElement; dismiss?: () => void }[] = []
  private nestedMenu = false
  private dismiss?: () => void
  private disposeDialogSelects?: () => void
  private cancelDialogRequest?: () => void
  private finishFolderConfirmation?: (confirmed: boolean) => void
  private disposed = false
  private busy: string | null = null
  private pendingActionPrompts = 0
  private idleWaiters = new Set<() => void>()
  private updateIdleWaiters = new Set<UpdateIdleWaiter>()
  private readonly busyEvent = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        busy: string | null
        pendingActionPrompts?: number
      }>
    ).detail
    this.busy = detail?.busy ?? null
    const promptCount = detail?.pendingActionPrompts
    this.pendingActionPrompts =
      typeof promptCount === 'number' && Number.isSafeInteger(promptCount) && promptCount > 0
        ? promptCount
        : 0
    const blocker = this.updateInstallBlocker()
    if (blocker) {
      for (const waiter of this.updateIdleWaiters) waiter.reject(blocker)
      this.updateIdleWaiters.clear()
    }
    if (!this.busy) {
      for (const resolve of this.idleWaiters) resolve()
      this.idleWaiters.clear()
      for (const waiter of this.updateIdleWaiters) waiter.resolve()
      this.updateIdleWaiters.clear()
    }
  }
  private drag?: { kind: 'tab' | 'group'; id: string }
  private menuRenderer: typeof import('./shell-menu').renderMenu | undefined
  private menuRequest = 0
  private menuPoint?: { x: number; y: number; anchor?: PopupAnchor }
  private menuEpoch = 0
  private currentMount = 0
  private pendingWorkspace?: Workspace
  private readonly resumeWorkspace = () => {
    if (this.pendingWorkspace) this.receiveWorkspace(this.pendingWorkspace)
  }
  private openEpoch = 0
  private openingRoot?: string
  private closingRoots = new Map<string, Promise<void>>()
  private disposeGit?: () => void
  private gitModule?: typeof import('./features/git/mount')
  hosted?: HostedShell
  private page = ''
  private withHosted(run: (controller: HostedShell) => void) {
    void import('./hosted-shell')
      .then(({ HostedShell }) => {
        if (this.disposed) return
        this.hosted ??= new HostedShell(
          this,
          this.options.locale,
          async (id, repo) => {
            if (hasEditor() && !(await requestEditorClose())) return
            if (this.disposed) return
            this.cancelOpening()
            this.activeRoot = null
            this.hosted!.select(id, repo)
            this.options.navigate(id ? 'hosted' : 'welcome')
          },
          (info) => void this.cloneDialog(info),
        )
        run(this.hosted)
      })
      .catch((error) => this.error(error))
  }
  receiveHosted(state: HostedState) {
    if (this.hosted || state.revision) this.withHosted((controller) => controller.receive(state))
  }
  loadHosted() {
    void nativeCall<HostedState>('load_hosted')
      .then((state) => this.receiveHosted(state))
      .catch(() => this.error(this.common('读取失败')))
  }
  refreshHosted() {
    if (this.page === 'hosted') this.options.render()
    else {
      const current = document.querySelector<HTMLElement>('[data-strips]')
      if (!current) return
      const wrapper = document.createElement('div')
      wrapper.innerHTML = this.chrome(this.page)
      const next = wrapper.firstElementChild as HTMLElement
      current.replaceWith(next)
      this.attach(next, this.page, true)
    }
  }
  get presentation() {
    return this.options.presentation?.()
  }
  constructor(private options: ShellOptions) {
    window.addEventListener('git:busy', this.busyEvent)
    window.addEventListener('gitgt:editor-closed', this.resumeWorkspace)
  }
  get isBusy() {
    return Boolean(this.busy)
  }
  waitForIdle(): Promise<void> {
    return this.busy ? new Promise((resolve) => this.idleWaiters.add(resolve)) : Promise.resolve()
  }
  async waitForUpdateInstallIdle(signal: AbortSignal): Promise<void> {
    const { waitForWorkspaceInstallIdle } = await import('./workspace-install-idle')
    return waitForWorkspaceInstallIdle(
      signal,
      () => Boolean(this.busy),
      () => this.updateInstallBlocker(),
      this.updateIdleWaiters,
    )
  }
  private updateInstallBlocker(): Error | undefined {
    if (this.disposed) return new UpdatePreparationBlockedError('Application window is closing')
    if (
      this.pendingActionPrompts > 0 ||
      document.querySelector(
        'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], [data-git-action-trigger-prompt]',
      )
    )
      return new UpdatePreparationBlockedError(
        'Dismiss open dialogs and Git Action prompts before installing the update',
      )
  }
  private cancelOpening() {
    this.openEpoch++
    this.openingRoot = undefined
  }
  initialize(value: unknown) {
    this.cancelOpening()
    this.state = normalizeWorkspace(value)
    this.persisted = structuredClone(this.state)
    if (native)
      void shellApi
        .syncTabs(this.state.tabs.map((tab) => tab.root))
        .catch((error) =>
          recordCapturedError(
            error,
            'workspace-tabs-sync',
            'Could not synchronize open project tabs.',
          ),
        )
    if (!this.state.tabs.some((t) => t.root === this.activeRoot)) this.activeRoot = null
    for (const root of this.grants)
      if (!this.state.tabs.some((t) => t.root === root)) void this.releaseRoot(root)
  }
  private t = (key: RepositoryKey) => repositoryText(this.options.locale(), key)
  private common = (key: Key) => translate(this.options.locale(), key)
  private groupName(id: string) {
    return this.state.groups.find((g) => g.id === id)?.name || this.t('默认分组')
  }
  private async save(state: Workspace) {
    this.state = state
    const before = this.persisted
    if (await this.options.save(state, before)) this.persisted = structuredClone(this.state)
  }
  receiveWorkspace(value: unknown) {
    const shared = normalizeWorkspace(value)
    this.pendingWorkspace = undefined
    const removedTabs = this.state.tabs.filter(
      (tab) =>
        !shared.tabs.some((item) => item.root === tab.root) &&
        !shared.recent.some((item) => item.root === tab.root),
    )
    // A peer may remove this project while its document is still being edited.
    // Keep the document available for recovery and reconcile the latest state on close.
    if (hasEditor() && removedTabs.some((tab) => tab.root === this.activeRoot)) {
      this.pendingWorkspace = shared
      return
    }
    const tabs = this.state.tabs
      .filter(
        (tab) =>
          shared.tabs.some((item) => item.root === tab.root) ||
          shared.recent.some((item) => item.root === tab.root),
      )
      .map((tab) => {
        const metadata =
          shared.tabs.find((item) => item.root === tab.root) ??
          shared.recent.find((item) => item.root === tab.root)
        return metadata
          ? { ...tab, name: metadata.name, groupId: metadata.groupId, pinned: metadata.pinned }
          : tab
      })
    tabs.sort(
      (a, b) =>
        shared.tabs.findIndex((item) => item.root === a.root) -
        shared.tabs.findIndex((item) => item.root === b.root),
    )
    this.state = { ...this.state, groups: shared.groups, recent: shared.recent, tabs }
    this.persisted = structuredClone(this.state)
    if (this.activeRoot && !tabs.some((tab) => tab.root === this.activeRoot)) {
      this.unmountGit()
      this.activeRoot = null
      this.options.navigate('welcome')
    }
    if (this.openingRoot && removedTabs.some((tab) => tab.root === this.openingRoot))
      this.cancelOpening()
    for (const tab of removedTabs) {
      void this.releaseRoot(tab.root)
      this.gitModule?.forgetGitRepository(tab.root)
    }
    if (native)
      void shellApi.syncTabs(tabs.map((tab) => tab.root)).catch((error) => this.error(error))
    const active = tabs.find((tab) => tab.root === this.activeRoot)
    if (active) this.state.activeGroupId = active.groupId
    else if (!shared.groups.some((group) => group.id === this.state.activeGroupId))
      this.state.activeGroupId = 'default'
  }
  private async moveTab(id: string, groupId: string, beforeId?: string) {
    const repo =
      this.state.tabs.find((tab) => tab.id === id) ?? this.state.recent.find((tab) => tab.id === id)
    if (!repo || !this.state.groups.some((group) => group.id === groupId)) return
    const moved = this.state.tabs.some((tab) => tab.id === id)
      ? moveRepository(this.state, id, groupId, beforeId)
      : {
          ...this.state,
          recent: this.state.recent.map((item) => (item.id === id ? { ...item, groupId } : item)),
        }
    if (repo.root === this.activeRoot) moved.activeGroupId = groupId
    await this.save(moved)
  }
  private async reorderTab(id: string, beforeId?: string) {
    const next = reorderRepository(this.state, id, beforeId)
    if (next !== this.state) await this.save(next)
  }
  private newId() {
    return crypto.randomUUID()
  }
  private nativeAttrs() {
    return native ? '' : `disabled title="${h(this.common('仅桌面可用'))}"`
  }
  chrome(page: string) {
    const remote = page === 'hosted' ? this.hosted?.group : undefined
    const groups: Array<Workspace['groups'][number] | import('./features/hosted/api').Group> = [
      ...this.state.groups,
      ...(this.hosted?.state.groups ?? []),
    ]
    const tabs = this.state.tabs.filter((t) => t.groupId === this.state.activeGroupId)
    const strips = <T extends { pinned?: boolean }>(items: T[], render: (item: T) => string) =>
      [true, false]
        .map((pinned) => {
          const rows = items.filter((item) => Boolean(item.pinned) === pinned)
          return rows.length
            ? `<div class="tab-strip ${pinned ? 'pinned-strip' : ''}">${rows.map(render).join('')}</div>`
            : ''
        })
        .join('')
    return `<div data-strips><div class="repository-groups" aria-label="${h(this.t('仓库'))}">${strips(groups, (g) => ('projects' in g ? this.hosted!.groupButton(g, remote?.id) : `<button class="repository-group" data-group="${h(g.id)}" draggable="true" aria-pressed="${!remote && g.id === this.state.activeGroupId}" title="${h(this.groupName(g.id))}">${icon(g.pinned ? 'pin' : 'box', 14)}<span class="repository-group-name">${h(this.groupName(g.id))}</span><span class="group-count">${this.state.tabs.filter((t) => t.groupId === g.id).length}</span></button>`))}<div class="tab-row-actions"><button class="icon-button" data-group-management title="${h(this.t('分组管理'))}" aria-label="${h(this.t('分组管理'))}">${icon('groupManage', 15)}</button></div></div>
      <div class="repository-tabs" role="tablist" aria-label="${h(this.t('仓库'))}">${
        remote
          ? this.hosted!.homeButton() +
            strips(
              remote.projects.filter((p) => !p.hidden),
              (p) => this.hosted!.tabButton(remote, p),
            )
          : strips(
              tabs,
              (t) =>
                `<div class="repository-tab" data-worktree="${!!t.isWorktree}" draggable="true" data-tab="${h(t.id)}" data-active="${page === 'repository' && t.root === this.activeRoot}"><button class="repository-tab-open" role="tab" aria-selected="${page === 'repository' && t.root === this.activeRoot}" data-open-tab="${h(t.id)}" title="${h(t.root)}">${icon(t.pinned ? 'pin' : t.isWorktree ? 'worktree' : 'folder', 15)}<span>${h(t.name)}</span></button><button class="tab-close" data-close-tab="${h(t.id)}" title="${h(this.t('关闭标签'))}" aria-label="${h(this.t('关闭标签'))}">${icon('close', 12)}</button></div>`,
            )
      }<div class="tab-row-actions"><button class="icon-button" data-add-repository title="${h(this.t('新增'))}" aria-label="${h(this.t('新增'))}">${icon('plus', 15)}</button></div></div></div>`
  }

  welcome() {
    const list = this.state.recent.slice(0, 6)
    return `<section class="repository-welcome"><div class="welcome-heading"><div class="welcome-mark">${icon('gitgt', 64)}</div><div><h1 tabindex="-1">${h(this.options.info().name)}</h1><span class="version">v${h(this.options.info().version)}</span></div></div>
      <div class="repository-actions"><button class="button primary" data-open-local ${this.nativeAttrs()}>${icon('folder', 17)}<span>${h(this.t('打开本地仓库'))}</span></button><button class="button secondary" data-clone ${this.nativeAttrs()}>${icon('download', 17)}<span>${h(this.t('克隆仓库'))}</span></button><button class="button secondary" data-init ${this.nativeAttrs()}>${icon('plus', 17)}<span>${h(this.t('创建本地仓库'))}</span></button><button class="button secondary" data-scan ${this.nativeAttrs()}>${icon('search', 17)}<span>${h(this.t('扫描目录'))}</span></button></div>
      ${native ? '' : `<p class="preview-notice">${h(this.t('浏览器预览'))}</p>`}
      <div class="recent-heading"><h2>${h(this.t('最近打开'))}</h2><button class="text-button" data-all-repositories>${h(this.t('更多'))}</button></div>
      <div class="recent-repositories">${list.length ? list.map((r) => `<div class="recent-repository" data-recent="${h(r.id)}"><button data-open-recent="${h(r.id)}" ${this.nativeAttrs()} title="${h(r.root)}">${icon(r.isWorktree ? 'worktree' : 'folder', 24)}<span><strong title="${h(r.name)}">${h(r.name)}</strong><span class="recent-path" title="${h(r.root)}">${h(r.root)}</span></span><span class="recent-group" title="${h(this.groupName(r.groupId))}">${h(this.groupName(r.groupId))}</span></button><button class="icon-button" data-recent-menu="${h(r.id)}" aria-haspopup="menu" aria-label="${h(this.t('更多'))} · ${h(r.name)}" title="${h(this.t('更多'))}">${icon('more', 17)}</button></div>`).join('') : `<div class="recent-empty">${h(this.t('没有最近仓库'))}</div>`}</div>
      <div class="welcome-footer"><button class="text-button welcome-footer-link" data-manage-groups>${h(this.t('分组管理'))}</button><button class="text-button welcome-footer-link" data-shell-settings>${h(this.common('设置'))}</button></div></section>`
  }
  private async allRepositories(remote = false) {
    const { showRepositories } = await import('./workspace-recents')
    if (this.disposed) return
    if (remote) {
      const hosted = this.hosted
      const group = hosted?.group
      if (!hosted || !group) return
      showRepositories({
        remote: true,
        list: hosted.visibleProjects(group).map((p) => ({
          id: p.id,
          name: p.path.split('/').at(-1)!,
          root: p.path,
          pinned: p.pinned,
          groupId: group.id,
          isWorktree: false,
        })),
        t: this.t,
        groupName: () => group.name,
        show: (...args) => this.show(...args),
        close: () => this.closeDialog(),
        closeLabel: this.common('关闭'),
        open: async ({ id }) => {
          if (
            hosted.group?.id === group.id &&
            hosted.project?.id !== id &&
            hosted.visibleProjects(hosted.group).some((p) => p.id === id)
          )
            hosted.navigate(group.id, id)
        },
      })
      return
    }
    showRepositories({
      list: [...knownRepositories(this.state)],
      t: this.t,
      groupName: (id) => this.groupName(id),
      show: (...args) => this.show(...args),
      close: () => this.closeDialog(),
      closeLabel: this.common('关闭'),
      open: (repo) => this.open(repo),
      deleteRepositories: native
        ? (repositories) => this.deleteRepositories(repositories)
        : undefined,
      context: (repo, x, y, keyboardOpened) => {
        this.menuPoint = { x, y }
        void this.repositoryMenu(repo, true, true, Boolean(keyboardOpened))
      },
    })
  }
  private deleteRepositories(repositories: Repository[]) {
    if (!native || !repositories.length) return
    const epoch = this.menuEpoch
    void import('./workspace-delete')
      .then(({ deleteRepositories }) => {
        if (this.disposed || epoch !== this.menuEpoch) return
        deleteRepositories(repositories, {
          t: this.t,
          show: (...args) => this.show(...args),
          closeRepositories: (roots) => this.closeRepositories(roots),
          removeRepository: (root, deleteFiles) => shellApi.removeRepository(root, deleteFiles),
          receiveWorkspace: (state) => this.receiveWorkspace(state),
          confirmFolderDeletion: (targets) => this.confirmFolderDeletion(targets),
          render: () => this.options.render(),
        })
      })
      .catch((error) => this.error(error))
  }
  private async closeRepositories(roots: string[]) {
    await this.waitForIdle()
    if (this.disposed) return
    const removing = new Set(roots)
    await this.closeSelectedTabs(this.state.tabs.filter((tab) => removing.has(tab.root)))
    // Removal callers must not delete a project if the document vetoed closing its tab.
    if (this.state.tabs.some((tab) => removing.has(tab.root))) throw new Error(this.common('取消'))
  }
  private async confirmFolderDeletion(repositories: Repository[]): Promise<boolean> {
    if (this.disposed) return false
    const { confirmFolderDeletion } = await import('./workspace-delete')
    if (this.disposed) return false
    return confirmFolderDeletion(repositories, {
      t: this.t,
      common: this.common,
      registerFinish: (finish) => {
        this.finishFolderConfirmation = finish
      },
      clearFinish: (finish) => {
        if (this.finishFolderConfirmation === finish) this.finishFolderConfirmation = undefined
      },
    })
  }
  attach(host: HTMLElement, page: string, stripsOnly = false) {
    this.page = page
    if (this.hosted) this.hosted.attach(host, page === 'hosted' && !stripsOnly)

    const clearDrag = () => {
      this.drag = undefined
      host.querySelectorAll<HTMLElement>('[data-drag-source], [data-drop-target]').forEach((el) => {
        if (el.dataset.dragSource) el.style.removeProperty('width')
        delete el.dataset.dragSource
        delete el.dataset.dropTarget
      })
    }
    host.querySelectorAll<HTMLElement>('.tab-strip').forEach((strip) => {
      strip.addEventListener(
        'wheel',
        (event) => {
          if (
            strip.scrollWidth > strip.clientWidth &&
            Math.abs(event.deltaY) > Math.abs(event.deltaX)
          ) {
            strip.scrollLeft += event.deltaY
            event.preventDefault()
          }
        },
        { passive: false },
      )
      strip.addEventListener('dragover', (event) => {
        const rect = strip.getBoundingClientRect()
        if (this.drag && (event.clientX < rect.left + 28 || event.clientX > rect.right - 28))
          strip.scrollLeft += event.clientX < rect.left + 28 ? -20 : 20
      })
    })
    const openBlankRowMenu = (row: HTMLElement, event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest(
          'button, [data-tab], [data-group], [data-hosted-tab], [data-hosted-group]',
        )
      ) {
        if (event.type === 'contextmenu') event.preventDefault()
        this.menuPoint = { x: event.clientX, y: event.clientY }
        if (row.matches('.repository-groups') && event.type === 'dblclick') this.editGroup()
        else this.addMenu()
      }
    }
    host.querySelectorAll<HTMLElement>('.repository-groups, .repository-tabs').forEach((row) => {
      row.addEventListener('dblclick', (event) => openBlankRowMenu(row, event))
      row.addEventListener('contextmenu', (event) => openBlankRowMenu(row, event))
    })
    const markDrop = (el: HTMLElement) => {
      host
        .querySelectorAll<HTMLElement>('[data-drop-target]')
        .forEach((row) => delete row.dataset.dropTarget)
      if (!el.dataset.dragSource) el.dataset.dropTarget = 'true'
    }

    host.querySelectorAll<HTMLElement>('[data-group]').forEach((el) => {
      el.addEventListener('click', async () => {
        if (hasEditor() && !(await requestEditorClose())) return
        if (this.disposed) return
        this.state.activeGroupId = el.dataset.group!
        const next = this.lastUsedInGroup(this.state.activeGroupId)
        if (next) void this.open(next)
        else {
          this.cancelOpening()
          if (page === 'repository' || page === 'hosted') {
            this.unmountGit()
            this.activeRoot = null
            this.options.navigate('welcome')
          }
          void this.save(this.state)
        }
      })
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.menuPoint = { x: e.clientX, y: e.clientY }
        this.groupMenu(el.dataset.group!)
      })
      el.addEventListener('dragstart', (e) => {
        this.drag = { kind: 'group', id: el.dataset.group! }
        el.style.width = `${el.getBoundingClientRect().width}px`
        if (typeof e.dataTransfer?.setDragImage === 'function') {
          const ghost = el.cloneNode(true) as HTMLElement
          const rect = el.getBoundingClientRect()
          ghost.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;pointer-events:none;z-index:2147483647;border:1px solid var(--c-border);box-sizing:border-box;`
          document.body.append(ghost)
          e.dataTransfer.setDragImage(ghost, e.clientX - rect.left, e.clientY - rect.top)
          setTimeout(() => ghost.remove(), 0)
        }
        el.dataset.dragSource = 'true'
        e.dataTransfer?.setData('text/plain', el.dataset.group!)
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
      })
      el.addEventListener('dragend', clearDrag)
      el.addEventListener('dragover', (e) => {
        if (this.drag) {
          e.preventDefault()
          markDrop(el)
        }
      })
      el.addEventListener('drop', async (e) => {
        e.preventDefault()
        const d = this.drag
        const rect = el.getBoundingClientRect()
        clearDrag()
        if (!d || (d.kind === 'group' && d.id === el.dataset.group)) return
        if (d.kind === 'tab') {
          const groupId = el.dataset.group!
          if (this.state.groups.some((group) => group.id === groupId))
            void this.moveTab(d.id, groupId)
          return
        }
        try {
          const { droppedGroups } = await import('./workspace-drop')
          if (this.disposed) return
          const groups = droppedGroups(this.state.groups, d.id, el.dataset.group!, e.clientX, rect)
          if (groups) await this.save({ ...this.state, groups })
        } catch (error) {
          this.error(error)
        }
      })
    })
    host.querySelectorAll<HTMLElement>('[data-tab]').forEach((el) => {
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.menuPoint = { x: e.clientX, y: e.clientY }
        const r = this.state.tabs.find((r) => r.id === el.dataset.tab)
        if (r) this.repositoryMenu(r, false)
      })
      el.addEventListener('dragstart', (e) => {
        this.drag = { kind: 'tab', id: el.dataset.tab! }
        el.style.width = `${el.getBoundingClientRect().width}px`
        if (typeof e.dataTransfer?.setDragImage === 'function') {
          const ghost = el.cloneNode(true) as HTMLElement
          const rect = el.getBoundingClientRect()
          ghost.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;pointer-events:none;z-index:2147483647;border:1px solid var(--c-border);box-sizing:border-box;`
          document.body.append(ghost)
          e.dataTransfer.setDragImage(ghost, e.clientX - rect.left, e.clientY - rect.top)
          setTimeout(() => ghost.remove(), 0)
        }
        el.dataset.dragSource = 'true'
        e.dataTransfer?.setData('text/plain', el.dataset.tab!)
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
      })
      el.addEventListener('dragover', (e) => {
        if (this.drag?.kind === 'tab') {
          e.preventDefault()
          markDrop(el)
        }
      })
      el.addEventListener('drop', async (e) => {
        e.preventDefault()
        const d = this.drag
        const rect = el.getBoundingClientRect()
        clearDrag()
        if (d?.kind !== 'tab' || d.id === el.dataset.tab) return
        try {
          const { droppedTab } = await import('./workspace-drop')
          if (this.disposed) return
          const target = droppedTab(this.state.tabs, d.id, el.dataset.tab!, e.clientX, rect)
          if (!target) return
          await this.reorderTab(d.id, target.beforeId)
        } catch (error) {
          this.error(error)
        }
      })
      el.addEventListener('dragend', clearDrag)
    })
    const bind = (selector: string, fn: (el: HTMLElement) => void) =>
      host.querySelectorAll<HTMLElement>(selector).forEach((el) =>
        el.addEventListener('click', () => {
          const rect = el.getBoundingClientRect()
          this.menuPoint = { x: rect.left, y: rect.bottom + 4, anchor: rect }
          fn(el)
        }),
      )
    bind('[data-home]', () => this.options.navigate('welcome'))
    bind('[data-shell-settings]', () => this.options.navigate('settings'))
    bind('[data-new-group]', () => this.editGroup())
    bind('[data-manage-groups], [data-group-management]', () => this.manageGroups())
    bind('[data-add-repository]', () => this.addMenu(true))
    bind('[data-open-local]', () => void this.chooseLocal())
    bind('[data-clone]', () => void this.cloneDialog())
    bind(
      '[data-all-repositories]',
      () => void this.allRepositories().catch((error) => this.error(error)),
    )
    bind(
      '[data-hosted-switch]',
      () => void this.allRepositories(true).catch((error) => this.error(error)),
    )
    bind('[data-init]', () => void this.initializeRepository())
    bind('[data-scan]', () => void this.scan())
    bind('[data-open-tab]', (el) => {
      const r = this.state.tabs.find((r) => r.id === el.dataset.openTab)
      if (r) void this.open(r)
    })
    bind('[data-close-tab]', (el) => void this.closeTab(el.dataset.closeTab!))
    bind('[data-open-recent]', (el) => {
      const r = this.state.recent.find((r) => r.id === el.dataset.openRecent)
      if (r) void this.open(r)
    })
    bind('[data-recent-menu]', (el) => {
      const r = this.state.recent.find((r) => r.id === el.dataset.recentMenu)
      if (r) this.repositoryMenu(r, true)
    })
    host.querySelectorAll<HTMLElement>('[data-recent]').forEach((el) =>
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.menuPoint = { x: e.clientX, y: e.clientY }
        const r = this.state.recent.find((r) => r.id === el.dataset.recent)
        if (r) this.repositoryMenu(r, true)
      }),
    )
    if (!stripsOnly && page === 'repository')
      void this.mountGit(host.querySelector<HTMLElement>('#git-host'))
  }
  unmountGit() {
    this.currentMount++
    this.disposeGit?.()
    this.disposeGit = undefined
  }
  private async mountGit(host: HTMLElement | null) {
    this.unmountGit()
    if (!host || !this.activeRoot) return
    const generation = this.currentMount
    const repo = this.state.tabs.find((r) => r.root === this.activeRoot)
    if (!repo) return
    host.innerHTML = `<div class="git-loading" role="status">${h(this.t('加载中'))}</div>`
    try {
      const module = await import('./features/git/mount')
      this.gitModule = module
      if (this.disposed || generation !== this.currentMount || !host.isConnected) return
      host.replaceChildren()
      this.disposeGit = module.mountGitWorkspace(host, {
        root: repo.root,
        name: repo.name,
        projectRoot: repo.parentRoot ?? repo.root,
        actionProjects: knownRepositories(this.state)
          // A linked worktree without its main root must not appear as a separate Action project.
          .filter((project) => !project.isWorktree || Boolean(project.parentRoot))
          .map((project) => {
            const projectRoot = project.parentRoot ?? project.root
            const rootName = projectRoot
              .replace(/[\\/]+$/, '')
              .split(/[\\/]/)
              .at(-1)
            return {
              root: projectRoot,
              name: project.parentRoot ? rootName || project.name : project.name,
            }
          }),
        isWorktree: repo.isWorktree,
        locale: this.options.locale(),
        onWorktree: (anchor) => void this.worktrees(repo, anchor?.getBoundingClientRect()),
        onSettings: () => this.options.navigate('settings'),
        onOpenRepositoryList: () => void this.allRepositories().catch((error) => this.error(error)),
      })
    } catch (error) {
      if (generation === this.currentMount && host.isConnected) {
        host.innerHTML = `<div class="git-loading danger">${h(this.message(error))}</div>`
        this.error(error)
      }
    }
  }
  async open(candidate: Pick<Repository, 'root' | 'groupId'> & Partial<Repository>) {
    if (!native) return
    const epoch = ++this.openEpoch
    this.openingRoot = candidate.root
    let acquired: string | undefined
    try {
      const closing = this.closingRoots.get(candidate.root)
      if (closing) {
        await closing
        if (this.disposed || epoch !== this.openEpoch) return
      }
      const info =
        (this.grants.has(candidate.root) &&
          this.state.tabs.find((tab) => tab.root === candidate.root)) ||
        (await nativeCall<RepositoryInfo>('git_open_repository', { path: candidate.root }))
      acquired = info.root
      this.grants.add(info.root)
      const aliases =
        candidate.root !== info.root ? await import('./lib/workspace-alias') : undefined
      const cancelled =
        !this.disposed &&
        epoch === this.openEpoch &&
        info.root !== this.activeRoot &&
        hasEditor() &&
        !(await requestEditorClose())
      if (this.disposed || epoch !== this.openEpoch || cancelled) {
        if (!this.state.tabs.some((t) => t.root === info.root || t.root === candidate.root)) {
          this.grants.delete(info.root)
          await nativeCall('git_close_repository', { root: info.root }).catch(() => {})
        }
        return
      }
      if (aliases) this.state = aliases.resolveWorkspaceAlias(this.state, candidate.root, info.root)
      const existing = this.state.tabs.find((r) => r.root === info.root)
      const repo: Repository = {
        id: existing?.id || candidate.id || this.newId(),
        root: info.root,
        name: candidate.name || info.name,
        groupId: this.state.groups.some((g) => g.id === candidate.groupId)
          ? candidate.groupId
          : 'default',
        isWorktree: info.isWorktree,
        parentRoot: info.isWorktree ? info.parentRoot || candidate.parentRoot : undefined,
        pinned: existing?.pinned ?? candidate.pinned,
      }
      this.state = rememberRepository(this.state, repo)
      this.activeRoot = repo.root
      await this.save(this.state)
      if (this.disposed || epoch !== this.openEpoch) return
      this.options.navigate('repository')
    } catch (error) {
      if (acquired && !this.state.tabs.some((r) => r.root === acquired)) {
        this.grants.delete(acquired)
        await nativeCall('git_close_repository', { root: acquired }).catch((closeError) =>
          recordCapturedError(
            closeError,
            'repository-open-cleanup',
            'Could not release a repository after opening it failed.',
            'warning',
          ),
        )
      }
      if (epoch === this.openEpoch && this.state.tabs.some((tab) => tab.root === candidate.root)) {
        // Keep the remembered tab so the user can remove it manually, but don't leave
        // the previously active repository visible after an unavailable project fails.
        if (hasEditor() && !(await requestEditorClose())) return
        if (this.disposed || epoch !== this.openEpoch) return
        this.unmountGit()
        this.activeRoot = null
        this.options.navigate('welcome')
      }
      if (this.disposed || epoch !== this.openEpoch) return
      this.error(acquired ? error : this.repositoryOpenError(error))
    } finally {
      if (epoch === this.openEpoch) this.openingRoot = undefined
    }
  }
  // Opening a repository precedes the lazy Git view. Use the shell's loaded catalog;
  // no native diagnostics, paths or arbitrary IPC payloads belong in a startup notice.
  private repositoryOpenError(error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
    switch (code) {
      case 'git.notRepo':
        return this.t('请选择工作目录')
      case 'git.spawnFailed':
      case 'git.unavailable':
        return this.t('无法运行Git')
      case 'git.readTimeout':
        return this.t('检查工作区超时')
      case 'io.notFound':
      case 'fs.notAFolder':
        return this.t('请选择已有目录')
      default:
        return this.t('无法验证工作区')
    }
  }
  private lastUsedInGroup(groupId: string) {
    const tabs = this.state.tabs.filter((tab) => tab.groupId === groupId)
    return lastUsedOpenRepository({ ...this.state, tabs })
  }
  private async closeSelectedTabs(
    closed: Repository[],
    replacement: () => Repository | null | undefined = () =>
      this.lastUsedInGroup(this.state.activeGroupId) ?? lastUsedOpenRepository(this.state),
    closingGroup?: string,
  ) {
    if (!closed.length) return
    const roots = new Set(closed.map((tab) => tab.root))
    if (this.activeRoot && roots.has(this.activeRoot) && hasEditor()) {
      if (!(await requestEditorClose()) || this.disposed) return
    }
    if (this.state.activeGroupId === closingGroup)
      this.state = { ...this.state, activeGroupId: 'default' }
    if (this.openingRoot && roots.has(this.openingRoot)) this.cancelOpening()
    const epoch = this.openEpoch
    const activeClosed = this.activeRoot !== null && roots.has(this.activeRoot)
    const selectNext = activeClosed && !this.openingRoot
    if (activeClosed) {
      this.unmountGit()
      this.activeRoot = null
    }
    this.state = { ...this.state, tabs: this.state.tabs.filter((tab) => !roots.has(tab.root)) }
    for (const tab of closed) {
      await this.releaseRoot(tab.root)
      this.gitModule?.forgetGitRepository(tab.root)
    }
    if (this.disposed) return
    if (selectNext && epoch === this.openEpoch) {
      const next = replacement()
      if (next) {
        await this.open(next)
        // A successful open saves both changes. A missing or superseded target may save neither.
        if (this.disposed || this.activeRoot) return
      } else this.options.navigate('welcome')
    }
    await this.save(this.state)
  }
  async closeTab(id: string) {
    // Switching views is asynchronous; closing must not revoke a running mutation.
    await this.waitForIdle()
    if (this.disposed) return
    const repo = this.state.tabs.find((tab) => tab.id === id)
    if (repo) await this.closeSelectedTabs([repo], () => this.lastUsedInGroup(repo.groupId))
  }
  async closeGroupTabs(id: string) {
    await this.waitForIdle()
    if (this.disposed) return
    const closed = this.state.tabs.filter((tab) => tab.groupId === id)
    if (!closed.length) return
    await this.closeSelectedTabs(closed, undefined, id)
  }
  private releaseRoot(root: string): Promise<void> {
    const pending = this.closingRoots.get(root)
    if (pending) return pending
    this.grants.delete(root)
    const close = nativeCall<void>('git_close_repository', { root })
      .catch((error) => this.error(error))
      .finally(() => this.closingRoots.delete(root))
    this.closingRoots.set(root, close)
    return close
  }
  private async chooseLocal() {
    const groupId = this.state.activeGroupId
    try {
      const path = await nativeCall<string | null>('git_choose_directory')
      if (path) await this.open({ root: path, groupId })
    } catch (error) {
      this.error(error)
    }
  }
  private async initializeRepository() {
    const groupId = this.state.activeGroupId
    try {
      const path = await nativeCall<string | null>('git_choose_directory')
      if (!path) return
      const info = await nativeCall<RepositoryInfo>('git_init_repository', { path, branch: null })
      await this.open({ ...info, groupId })
    } catch (error) {
      this.error(error)
    }
  }
  private async scan() {
    try {
      const { scanRepositories } = await import('./workspace-scan')
      await scanRepositories({
        locale: this.options.locale(),
        t: this.t,
        state: () => this.state,
        save: (value) => this.save(value),
        show: (title, body, submit, button, secondaryAction) =>
          this.show(title, body, submit, button, undefined, false, secondaryAction),
        open: (repo) => this.open(repo),
        alive: () => !this.disposed,
      })
    } catch (error) {
      this.error(error)
    }
  }
  private addMenu(fromPlus = false) {
    this.menu(this.t('新增'), [
      { label: this.t('新增分组'), action: () => this.editGroup() },
      {
        label: this.t('打开仓库'),
        action: () => void this.allRepositories().catch((error) => this.error(error)),
      },
      { label: this.t('打开本地仓库'), action: () => void this.chooseLocal(), disabled: !native },
      { label: this.t('克隆仓库'), action: () => this.cloneDialog(), disabled: !native },
      {
        label: this.t('创建本地仓库'),
        action: () => void this.initializeRepository(),
        disabled: !native,
      },
      { label: this.t('扫描目录'), action: () => void this.scan(), disabled: !native },
      ...(fromPlus
        ? [
            { label: '', action: () => {}, separator: true },
            {
              label: this.t('添加远程分组'),
              action: () => this.withHosted((controller) => controller.manage()),
              disabled: !native,
              emphasis: 'accent' as const,
            },
          ]
        : []),
    ])
  }
  private editGroup(id?: string) {
    const epoch = this.menuEpoch
    void import('./workspace-repository-menu')
      .then(({ renderGroupEditor }) => {
        if (this.disposed || epoch !== this.menuEpoch) return
        renderGroupEditor(id, {
          state: () => this.state,
          t: this.t,
          common: this.common,
          show: (title, body, submit, button, danger) =>
            this.show(title, body, submit, button, undefined, danger),
          save: (state) => this.save(state),
          newId: () => this.newId(),
        })
      })
      .catch((error) => this.error(error))
  }

  private manageGroups() {
    const epoch = this.menuEpoch
    void import('./workspace-repository-menu')
      .then(({ renderGroupManager }) => {
        if (this.disposed || epoch !== this.menuEpoch) return
        renderGroupManager({
          remoteGroups: this.hosted?.state.groups,
          manageRemote: (id) => this.hosted?.manage(id),
          state: () => this.state,
          t: this.t,
          common: this.common,
          groupName: (id) => this.groupName(id),
          show: (title, body, submit, button, danger) =>
            this.show(title, body, submit, button, undefined, danger),
          save: (state) => this.save(state),
          removeRepository: (root, deleteFiles) => shellApi.removeRepository(root, deleteFiles),
          receiveWorkspace: (state) => this.receiveWorkspace(state),
          closeRepositories: (roots) => this.closeRepositories(roots),
          confirmFolderDeletion: (repositories) => this.confirmFolderDeletion(repositories),
          editGroup: () => this.editGroup(),
          newId: () => this.newId(),
          render: () => this.options.render(),
        })
      })
      .catch((error) => this.error(error))
  }

  private async groupMenu(id: string) {
    const epoch = this.menuEpoch
    try {
      const { renderGroupMenu } = await import('./workspace-repository-menu')
      if (this.disposed || epoch !== this.menuEpoch) return
      renderGroupMenu(id, {
        state: () => this.state,
        t: this.t,
        groupName: (group) => this.groupName(group),
        open: (repo) => this.open(repo),
        removeRepository: (root, deleteFiles) => shellApi.removeRepository(root, deleteFiles),
        receiveWorkspace: (state) => this.receiveWorkspace(state),
        closeGroupTabs: (group) => this.closeGroupTabs(group),
        closeRepositories: (roots) => this.closeRepositories(roots),
        confirmFolderDeletion: (repositories) => this.confirmFolderDeletion(repositories),
        save: (state) => this.save(state),
        show: (title, body, submit, button, danger) =>
          this.show(title, body, submit, button, undefined, danger),
        menu: (...args) => this.menu(...args),
        error: (error) => this.error(error),
        editGroup: (group) => this.editGroup(group),
      })
    } catch (error) {
      this.error(error)
    }
  }
  private async repositoryMenu(
    repo: Repository,
    recent: boolean,
    nested = false,
    dismissOnHorizontalArrow = false,
  ) {
    const epoch = this.menuEpoch
    try {
      const { renderRepositoryMenu } = await import('./workspace-repository-menu')
      if (this.disposed || epoch !== this.menuEpoch) return
      renderRepositoryMenu(repo, recent, {
        state: () => this.state,
        t: this.t,
        common: this.common,
        groupName: (id) => this.groupName(id),
        moveTab: (id, group, before) => this.moveTab(id, group, before),
        reorderTab: (id, before) => this.reorderTab(id, before),
        save: (state) => this.save(state),
        open: (repo) => this.open(repo),
        closeTab: (id) => this.closeTab(id),
        closeTabs: (id, side) => this.closeTabs(id, side),
        closeRepositories: (roots) => this.closeRepositories(roots),
        confirmFolderDeletion: (repositories) => this.confirmFolderDeletion(repositories),
        error: (error) => this.error(error),
        receiveWorkspace: (state) => this.receiveWorkspace(state),
        removeRepository: (root, deleteFiles) => shellApi.removeRepository(root, deleteFiles),
        closeGroupTabs: (group) => this.closeGroupTabs(group),
        render: () => this.options.render(),
        show: (title, body, submit, button, danger) =>
          this.show(title, body, submit, button, undefined, danger),
        menu: (title, items) => {
          if (nested) this.nestedMenu = true
          this.menu(title, items, undefined, undefined, dismissOnHorizontalArrow)
        },
      })
    } catch (error) {
      this.error(error)
    }
  }
  private async closeTabs(id: string, side: 'other' | 'left' | 'right') {
    await this.waitForIdle()
    if (this.disposed) return
    const { repositoryTabsToClose } = await import('./workspace-repository-menu')
    if (this.disposed) return
    const ids = new Set(repositoryTabsToClose(this.state, id, side))
    const closed = this.state.tabs.filter((tab) => ids.has(tab.id))
    await this.closeSelectedTabs(closed, () => this.state.tabs.find((tab) => tab.id === id))
  }
  private async cloneDialog(source?: import('./features/hosted/model').RepositoryInfo) {
    const groupId = this.state.activeGroupId
    try {
      const { openCloneDialog } = await import('./workspace-clone')
      if (this.disposed) return
      openCloneDialog({
        t: this.t,
        source: source && {
          ...source,
          groupId,
          groups: this.state.groups.map((g) => ({ ...g, name: this.groupName(g.id) })),
        },
        show: (...args) => this.show(...args),
        open: (info, selected) => this.open({ ...info, groupId: selected ?? groupId }),
        alive: (form) => !this.disposed && form.isConnected,
        error: (error) => this.error(error),
      })
    } catch (error) {
      this.error(error)
    }
  }
  private async worktrees(repo: Repository, anchor?: PopupAnchor) {
    const epoch = this.menuEpoch
    try {
      const { Worktrees } = await import('./workspace-worktrees')
      if (this.disposed || epoch !== this.menuEpoch || this.activeRoot !== repo.root) return
      await new Worktrees({
        state: () => this.state,
        activeRoot: () => this.activeRoot,
        disposed: () => this.disposed,
        epoch: () => this.menuEpoch,
        groupName: (id) => this.groupName(id),
        t: this.t,
        show: (title, body, submit, button, danger) =>
          this.show(title, body, submit, button, undefined, danger),
        menu: (...args) => this.menu(...args),
        error: (error) => this.error(error),
        waitForIdle: () => this.waitForIdle(),
        receiveWorkspace: (workspace) => this.receiveWorkspace(workspace),
        open: (repo) => this.open(repo),
      }).worktrees(repo, anchor)
    } catch (error) {
      this.error(error)
    }
  }
  menu(
    title: string,
    items: import('./shell-menu').ShellMenuItem[],
    anchor?: PopupAnchor,
    position?: { x: number; y: number },
    dismissOnHorizontalArrow = false,
  ) {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const rect = focused?.getBoundingClientRect()
    const point = position ??
      this.menuPoint ?? { x: rect?.left || 16, y: rect?.bottom ? rect.bottom + 4 : 120 }
    this.menuPoint = undefined
    const request = ++this.menuRequest
    const render = () => {
      if (this.disposed || request !== this.menuRequest) return
      const nestedParent = this.nestedMenu ? this.dialog : undefined
      if (this.nestedMenu && this.dialog) {
        this.parentMenus.push({ dialog: this.dialog, dismiss: this.dismiss })
        this.nestedMenu = false
      } else this.closeDialog()
      this.menuRenderer!(
        {
          current: () => this.dialog,
          mount: () => nestedParent,
          parent: (node) => this.parentMenus.some((parent) => parent.dialog.contains(node)),
          register: (dialog, dismiss) => {
            this.dialog = dialog
            this.dismiss = dismiss
          },
          close: () => this.closeDialog(),
          pop: () => this.popMenu(),
          nested: (point, action) => {
            this.menuPoint = point
            this.nestedMenu = true
            action()
          },
          open: (title, items) =>
            this.menu(title, items, undefined, undefined, dismissOnHorizontalArrow),
        },
        title,
        items,
        point,
        anchor,
        focused,
        dismissOnHorizontalArrow,
      )
    }
    if (this.menuRenderer) render()
    else
      void import('./shell-menu').then(({ renderMenu }) => {
        this.menuRenderer = renderMenu
        render()
      })
  }
  confirm(title: string, message: string, danger = false): Promise<boolean> {
    return new Promise((resolve) => {
      this.show(
        title,
        `<p>${h(message)}</p>`,
        async () => resolve(true),
        this.t('确定'),
        () => resolve(false),
        danger,
      )
    })
  }
  show(
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    cancelRequest?: () => void,
    danger = false,
    secondaryAction?: {
      label: string
      submit: (form: HTMLFormElement) => Promise<unknown>
    },
  ) {
    this.closeDialog()
    const dialog = document.createElement('dialog')
    dialog.className = 'repository-dialog'
    dialog.setAttribute('aria-label', title)
    dialog.innerHTML = `<form><h2>${h(title)}</h2><div class="repository-dialog-body">${body}</div><p class="danger form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button secondary" data-cancel>${h(this.common('取消'))}</button>${secondaryAction ? `<button type="button" class="button secondary" data-secondary-action>${h(secondaryAction.label)}</button>` : ''}<button type="submit" class="button ${danger || title === this.t('强制删除') ? 'danger' : 'primary'}">${h(button)}</button></div></form>`
    document.body.append(dialog)
    this.dialog = dialog
    this.cancelDialogRequest = cancelRequest
    this.disposeDialogSelects = enhanceSelects(dialog)
    this.dismiss = presentDialog(dialog)
    let busy = false
    dialog.addEventListener('cancel', (e) => {
      if (busy && !cancelRequest) e.preventDefault()
      else this.closeDialog()
    })
    dialog.querySelector('[data-cancel]')?.addEventListener('click', () => {
      if (!busy || cancelRequest) this.closeDialog()
    })
    const form = dialog.querySelector('form')!
    const perform = async (action: (form: HTMLFormElement) => Promise<unknown>) => {
      if (busy) return
      busy = true
      form
        .querySelectorAll<HTMLButtonElement>('button')
        .forEach((b) => (b.disabled = !(cancelRequest && b.hasAttribute('data-cancel'))))
      try {
        await action(form)
        if (this.dialog === dialog) this.closeDialog()
      } catch (error) {
        this.logError(error, 'workspace-dialog-operation')
        form.querySelector('.form-error')!.textContent = this.message(error)
      } finally {
        busy = false
        form.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = false))
        form.dispatchEvent(new Event('gitgt:dialog-idle'))
      }
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      void perform(submit)
    })
    dialog
      .querySelector('[data-secondary-action]')
      ?.addEventListener('click', () => void perform(secondaryAction!.submit))
    return form
  }
  private message(error: unknown) {
    if (error instanceof Error) return sanitizeGitText(error.message)
    if (error && typeof error === 'object') {
      const value = error as Record<string, unknown>
      if (typeof value.message === 'string') return sanitizeGitText(value.message)
      if (value.params && typeof value.params === 'object') {
        const params = value.params as Record<string, unknown>
        if (typeof params.message === 'string')
          return sanitizeGitText(
            params.message + (typeof params.command === 'string' ? `\n${params.command}` : ''),
          )
      }
      return this.common('未知错误')
    }
    return sanitizeGitText(String(error))
  }
  private logError(error: unknown, kind = 'workspace-operation') {
    const message = this.message(error)
    recordCapturedError(error, kind, message)
  }
  error(error: unknown) {
    const message = this.message(error)
    this.logError(error)
    void import('./shared/notice').then(({ notify }) => {
      if (!this.disposed) notify(message, 'error')
    })
  }
  private popMenu() {
    if (!this.parentMenus.length) {
      this.closeDialog()
      return
    }
    this.dismiss?.()
    this.dialog?.remove()
    const parent = this.parentMenus.pop()!
    this.dialog = parent.dialog
    this.dismiss = parent.dismiss
  }
  closeDialog() {
    this.finishFolderConfirmation?.(false)
    this.menuRequest++
    while (this.parentMenus.length) {
      const parent = this.parentMenus.pop()!
      parent.dismiss?.()
      parent.dialog.remove()
    }
    this.nestedMenu = false
    this.menuEpoch++
    this.disposeDialogSelects?.()
    this.disposeDialogSelects = undefined
    this.cancelDialogRequest?.()
    this.cancelDialogRequest = undefined
    this.dismiss?.()
    this.dismiss = undefined
    this.dialog?.remove()
    this.dialog = undefined
  }
  handleMenu(action: string) {
    if (this.page === 'hosted' && action === 'shell:close-tab') this.hosted?.closeActive()
    if (action.startsWith('git:')) {
      if (this.page === 'hosted') return
      window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: action.slice(4) }))
      return
    }
    if (action === 'shell:welcome') this.options.navigate('welcome')
    if (action === 'shell:repositories')
      void this.allRepositories().catch((error) => this.error(error))
    if (action === 'shell:settings') this.options.navigate('settings')
    if (action === 'shell:open') void this.chooseLocal()
    if (action === 'shell:clone') this.cloneDialog()
    if (action === 'shell:init') void this.initializeRepository()
    if (action === 'shell:scan') void this.scan()
    if (action === 'shell:group') this.editGroup()
    if (action === 'shell:group-management') this.manageGroups()
    const repo = this.state.tabs.find((r) => r.root === this.activeRoot)
    if (action === 'shell:close-tab' && repo) void this.closeTab(repo.id)
    if (action === 'shell:worktree' && repo)
      void this.worktrees(
        repo,
        document
          .querySelector<HTMLElement>('[data-git-action="worktree"]')
          ?.getBoundingClientRect(),
      )
  }
  dispose() {
    this.disposed = true
    this.cancelOpening()
    this.unmountGit()
    this.closeDialog()
    this.grants.clear()
    this.hosted?.dispose()
    window.removeEventListener('git:busy', this.busyEvent)
    window.removeEventListener('gitgt:editor-closed', this.resumeWorkspace)
    for (const resolve of this.idleWaiters) resolve()
    this.idleWaiters.clear()
    for (const waiter of this.updateIdleWaiters)
      waiter.reject(new Error('Application window closed during update preparation'))
    this.updateIdleWaiters.clear()
    this.pendingActionPrompts = 0
  }
}
