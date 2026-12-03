import { api as shellApi, native, nativeCall, type AppInfo } from './lib/api'
import { escapeHtml, type Locale } from './lib/settings'
import { icon } from './lib/icons'
import {
  emptyWorkspace,
  moveRepository,
  normalizeWorkspace,
  rememberRepository,
  removeGroup,
  WORKSPACE_LIMITS,
  type Repository,
  type Workspace,
} from './lib/workspace'
import { repositoryText, type RepositoryKey } from './repository-copy'
import { translate, type Key } from './i18n'
import { presentDialog } from './shared/dialog'
import { sanitizeGitText } from './lib/redact'
import { enhanceSelects } from './shared/lazy-select'
import { type PopupAnchor } from './shared/popup'

type RepositoryInfo = { root: string; name: string; isWorktree: boolean; parentRoot?: string }
type ShellOptions = {
  locale: () => Locale
  info: () => AppInfo
  render: () => void
  save: (state: Workspace, before: Workspace) => Promise<boolean>
  navigate: (page: 'welcome' | 'repository' | 'settings') => void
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
  private disposed = false
  private busy: string | null = null
  private idleWaiters = new Set<() => void>()
  private readonly busyEvent = (event: Event) => {
    this.busy = (event as CustomEvent<{ busy: string | null }>).detail.busy
    if (!this.busy) {
      for (const resolve of this.idleWaiters) resolve()
      this.idleWaiters.clear()
    }
  }
  private drag?: { kind: 'tab' | 'group'; id: string }
  private menuRenderer: typeof import('./shell-menu').renderMenu | undefined
  private menuRequest = 0
  private menuPoint?: { x: number; y: number; anchor?: PopupAnchor }
  private menuEpoch = 0
  private currentMount = 0
  private openEpoch = 0
  private disposeGit?: () => void
  private gitModule?: typeof import('./features/git/mount')
  constructor(private options: ShellOptions) {
    window.addEventListener('git:busy', this.busyEvent)
  }
  get isBusy() {
    return Boolean(this.busy)
  }
  waitForIdle(): Promise<void> {
    return this.busy ? new Promise((resolve) => this.idleWaiters.add(resolve)) : Promise.resolve()
  }
  guardNavigation(): boolean {
    return true
  }
  initialize(value: unknown) {
    this.openEpoch++
    this.state = normalizeWorkspace(value)
    this.persisted = structuredClone(this.state)
    if (native) void shellApi.syncTabs(this.state.tabs.map((tab) => tab.root)).catch(() => {})
    if (!this.state.tabs.some((t) => t.root === this.activeRoot)) this.activeRoot = null
    for (const root of this.grants)
      if (!this.state.tabs.some((t) => t.root === root)) {
        this.grants.delete(root)
        void nativeCall('git_close_repository', { root }).catch((error) => this.error(error))
      }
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
    if (native)
      void shellApi.syncTabs(tabs.map((tab) => tab.root)).catch((error) => this.error(error))
    const active = tabs.find((tab) => tab.root === this.activeRoot)
    if (active) this.state.activeGroupId = active.groupId
    else if (!shared.groups.some((group) => group.id === this.state.activeGroupId))
      this.state.activeGroupId = 'default'
  }
  private async moveTab(id: string, groupId: string, beforeId?: string) {
    if (!this.guardNavigation()) return
    const repo =
      this.state.tabs.find((tab) => tab.id === id) ?? this.state.recent.find((tab) => tab.id === id)
    if (!repo) return
    if (native) {
      try {
        const shared = await shellApi.moveRepository(
          repo.root,
          groupId,
          this.state.tabs.find((tab) => tab.id === beforeId)?.root,
        )
        this.receiveWorkspace(shared)
        this.options.render()
      } catch (error) {
        this.error(error)
      }
    } else {
      const moved = moveRepository(this.state, id, groupId, beforeId)
      if (repo.root === this.activeRoot) moved.activeGroupId = groupId
      await this.save(moved)
    }
  }
  private newId() {
    return crypto.randomUUID()
  }
  private nativeAttrs() {
    return native ? '' : `disabled title="${h(this.common('仅桌面可用'))}"`
  }
  chrome(page: string) {
    const groups = this.state.groups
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
    return `<div class="repository-groups" aria-label="${h(this.t('仓库'))}">${strips(groups, (g) => `<button class="repository-group" data-group="${h(g.id)}" draggable="true" aria-pressed="${g.id === this.state.activeGroupId}" title="${h(this.groupName(g.id))}">${icon(g.pinned ? 'pin' : 'box', 14)}<span>${h(this.groupName(g.id))}</span><span class="group-count">${this.state.tabs.filter((t) => t.groupId === g.id).length}</span></button>`)}<div class="tab-row-actions"><button class="icon-button" data-new-group title="${h(this.t('新建分组'))}" aria-label="${h(this.t('新建分组'))}">${icon('plus', 14)}</button></div></div>
      <div class="repository-tabs" role="tablist" aria-label="${h(this.t('仓库'))}">${strips(tabs, (t) => `<div class="repository-tab" draggable="true" data-tab="${h(t.id)}" data-active="${page === 'repository' && t.root === this.activeRoot}"><button class="repository-tab-open" role="tab" aria-selected="${page === 'repository' && t.root === this.activeRoot}" data-open-tab="${h(t.id)}" title="${h(t.root)}">${icon(t.pinned ? 'pin' : t.isWorktree ? 'worktree' : 'folder', 15)}<span>${h(t.name)}</span></button><button class="tab-close" data-close-tab="${h(t.id)}" title="${h(this.t('关闭标签'))}" aria-label="${h(this.t('关闭标签'))}">${icon('close', 12)}</button></div>`)}<div class="tab-row-actions"><button class="icon-button" data-add-repository title="${h(this.t('新增仓库'))}" aria-label="${h(this.t('新增仓库'))}">${icon('plus', 15)}</button></div></div>`
  }

  welcome() {
    const list = this.state.recent.slice(0, 6)
    return `<section class="repository-welcome"><div class="welcome-heading"><div class="welcome-mark">${icon('gitgt', 64)}</div><div><h1 tabindex="-1">${h(this.options.info().name)}</h1><span class="version">v${h(this.options.info().version)}</span></div></div>
      <div class="repository-actions"><button class="button primary" data-open-local ${this.nativeAttrs()}>${icon('folder', 17)}<span>${h(this.t('打开本地仓库'))}</span></button><button class="button secondary" data-clone ${this.nativeAttrs()}>${icon('download', 17)}<span>${h(this.t('克隆仓库'))}</span></button><button class="button secondary" data-init ${this.nativeAttrs()}>${icon('plus', 17)}<span>${h(this.t('创建本地仓库'))}</span></button><button class="button secondary" data-scan ${this.nativeAttrs()}>${icon('search', 17)}<span>${h(this.t('扫描目录'))}</span></button></div>
      ${native ? '' : `<p class="preview-notice">${h(this.t('浏览器预览'))}</p>`}
      <div class="recent-heading"><h2>${h(this.t('最近打开'))}</h2><button class="text-button" data-all-repositories>${h(this.t('更多'))}</button></div>
      <div class="recent-repositories">${list.length ? list.map((r) => `<div class="recent-repository" data-recent="${h(r.id)}"><button data-open-recent="${h(r.id)}" ${this.nativeAttrs()} title="${h(r.root)}">${icon(r.isWorktree ? 'worktree' : 'folder', 24)}<span><strong title="${h(r.name)}">${h(r.name)}</strong><span class="recent-path" title="${h(r.root)}">${h(r.root)}</span></span><span class="recent-group" title="${h(this.groupName(r.groupId))}">${h(this.groupName(r.groupId))}</span></button><button class="icon-button" data-recent-menu="${h(r.id)}" aria-label="${h(r.name)}" title="${h(this.t('移至分组'))}">${icon('more', 17)}</button></div>`).join('') : `<div class="recent-empty">${h(this.t('没有最近仓库'))}</div>`}</div>
      <div class="welcome-footer"><button class="text-button" data-new-group>${h(this.t('新建分组'))}</button><button class="text-button" data-shell-settings>${h(this.common('设置'))}</button></div></section>`
  }
  private async allRepositories() {
    const { showRepositories } = await import('./workspace-recents')
    if (this.disposed) return
    showRepositories({
      list: [
        ...this.state.recent,
        ...this.state.tabs.filter((tab) => !this.state.recent.some((r) => r.root === tab.root)),
      ],
      t: this.t,
      groupName: (id) => this.groupName(id),
      show: (...args) => this.show(...args),
      close: () => this.closeDialog(),
      open: (repo) => this.open(repo),
      context: (repo, x, y) => {
        this.menuPoint = { x, y }
        this.repositoryMenu(repo, true)
      },
    })
  }
  attach(host: HTMLElement, page: string) {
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
    host.querySelectorAll<HTMLElement>('.repository-groups, .repository-tabs').forEach((row) =>
      row.addEventListener('dblclick', (event) => {
        if (
          event.target instanceof Element &&
          !event.target.closest('button, [data-tab], [data-group]')
        ) {
          this.menuPoint = { x: event.clientX, y: event.clientY }
          if (row.matches('.repository-groups')) this.editGroup()
          else this.addMenu()
        }
      }),
    )
    const markDrop = (el: HTMLElement) => {
      host
        .querySelectorAll<HTMLElement>('[data-drop-target]')
        .forEach((row) => delete row.dataset.dropTarget)
      if (!el.dataset.dragSource) el.dataset.dropTarget = 'true'
    }

    host.querySelectorAll<HTMLElement>('[data-group]').forEach((el) => {
      el.addEventListener('click', () => {
        if (!this.guardNavigation()) return
        this.state.activeGroupId = el.dataset.group!
        const next = this.state.tabs.find((r) => r.groupId === this.state.activeGroupId)
        if (page === 'repository' && next) void this.open(next)
        else {
          if (page === 'repository') {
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
      el.addEventListener('drop', (e) => {
        e.preventDefault()
        const d = this.drag
        clearDrag()
        if (!d || (d.kind === 'group' && d.id === el.dataset.group)) return
        if (d.kind === 'tab') {
          void this.moveTab(d.id, el.dataset.group!)
          return
        }
        const groups = this.state.groups.filter((g) => g.id !== d.id)
        const item = this.state.groups.find((g) => g.id === d.id)
        if (item) {
          groups.splice(
            groups.findIndex((g) => g.id === el.dataset.group),
            0,
            item,
          )
          void this.save({ ...this.state, groups })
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
      el.addEventListener('drop', (e) => {
        e.preventDefault()
        const d = this.drag
        clearDrag()
        if (d?.kind === 'tab') void this.moveTab(d.id, this.state.activeGroupId, el.dataset.tab)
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
    bind('[data-add-repository]', () => this.addMenu())
    bind('[data-open-local]', () => void this.chooseLocal())
    bind('[data-clone]', () => void this.cloneDialog())
    bind(
      '[data-all-repositories]',
      () => void this.allRepositories().catch((error) => this.error(error)),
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
    if (page === 'repository') void this.mountGit(host.querySelector<HTMLElement>('#git-host'))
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
        locale: this.options.locale(),
        onWorktree: (anchor) => void this.worktrees(repo, anchor?.getBoundingClientRect()),
        onSettings: () => this.options.navigate('settings'),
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
    if (!this.guardNavigation()) return
    const epoch = ++this.openEpoch
    let acquired: string | undefined
    try {
      const info = await nativeCall<RepositoryInfo>('git_open_repository', { path: candidate.root })
      acquired = info.root
      this.grants.add(info.root)
      const aliases =
        candidate.root !== info.root ? await import('./lib/workspace-alias') : undefined
      if (this.disposed || epoch !== this.openEpoch) {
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
        parentRoot: candidate.parentRoot || info.parentRoot,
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
        await nativeCall('git_close_repository', { root: acquired }).catch(() => {})
      }
      this.error(error)
    }
  }
  async closeTab(id: string) {
    // Switching views is asynchronous; closing must not revoke a running mutation.
    await this.waitForIdle()
    if (this.disposed) return
    this.openEpoch++
    const repo = this.state.tabs.find((t) => t.id === id)
    if (!repo) return
    if (this.activeRoot === repo.root) this.unmountGit()
    this.state = { ...this.state, tabs: this.state.tabs.filter((t) => t.id !== id) }
    this.grants.delete(repo.root)
    await nativeCall('git_close_repository', { root: repo.root }).catch((error) =>
      this.error(error),
    )
    if (this.gitModule) this.gitModule.forgetGitRepository(repo.root)
    if (this.activeRoot === repo.root) {
      this.activeRoot = null
      const next = this.state.tabs.find((t) => t.groupId === repo.groupId)
      if (next) {
        await this.open(next)
        return
      }
      this.options.navigate('welcome')
    }
    await this.save(this.state)
  }
  private async chooseLocal() {
    try {
      const path = await nativeCall<string | null>('git_choose_directory')
      if (path) await this.open({ root: path, groupId: this.state.activeGroupId })
    } catch (error) {
      this.error(error)
    }
  }
  private async initializeRepository() {
    try {
      const path = await nativeCall<string | null>('git_choose_directory')
      if (!path) return
      const info = await nativeCall<RepositoryInfo>('git_init_repository', { path, branch: null })
      await this.open({ ...info, groupId: this.state.activeGroupId })
    } catch (error) {
      this.error(error)
    }
  }
  private async scan() {
    try {
      const { scanRepositories } = await import('./workspace-scan')
      await scanRepositories({
        t: this.t,
        state: () => this.state,
        save: (value) => this.save(value),
        show: (...args) => this.show(...args),
        alive: () => !this.disposed,
        button: this.common('应用配置'),
      })
    } catch (error) {
      this.error(error)
    }
  }
  private addMenu() {
    this.menu(this.t('新增仓库'), [
      { label: this.t('打开本地仓库'), action: () => void this.chooseLocal(), disabled: !native },
      { label: this.t('克隆仓库'), action: () => this.cloneDialog(), disabled: !native },
      {
        label: this.t('创建本地仓库'),
        action: () => void this.initializeRepository(),
        disabled: !native,
      },
      { label: this.t('扫描目录'), action: () => void this.scan(), disabled: !native },
      { label: this.t('新建分组'), action: () => this.editGroup() },
    ])
  }
  private editGroup(id?: string) {
    const current = this.state.groups.find((g) => g.id === id)
    this.show(
      this.t(id ? '重命名' : '新建分组'),
      `<label>${h(this.t('分组名称'))}<input class="text-input" name="name" required maxlength="100" value="${h(current?.name || '')}" autofocus></label>`,
      async (form) => {
        const name = String(new FormData(form).get('name') || '').trim()
        if (!name) return
        if (current) {
          await this.save({
            ...this.state,
            groups: this.state.groups.map((g) => (g.id === id ? { ...g, name } : g)),
          })
        } else {
          if (this.state.groups.length >= WORKSPACE_LIMITS.groups)
            throw new Error('Maximum group count reached')
          const group = { id: this.newId(), name }
          await this.save({
            ...this.state,
            groups: [...this.state.groups, group],
            activeGroupId: group.id,
          })
        }
      },
      this.common('应用配置'),
    )
  }
  private groupMenu(id: string) {
    const reorder = (offset: number) => {
      const groups = [...this.state.groups]
      const from = groups.findIndex((g) => g.id === id)
      const to = from + offset
      if (to < 0 || to >= groups.length) return
      ;[groups[from], groups[to]] = [groups[to], groups[from]]
      void this.save({ ...this.state, groups })
    }
    const group = this.state.groups.find((g) => g.id === id)
    this.menu(this.groupName(id), [
      {
        label: this.t('新窗口打开'),
        action: () => void shellApi.newGroupWindow(id).catch((error) => this.error(error)),
        disabled: !native,
      },
      {
        label: this.t(group?.pinned ? '取消固定' : '固定左侧'),
        action: () =>
          void this.save({
            ...this.state,
            groups: this.state.groups.map((g) => (g.id === id ? { ...g, pinned: !g.pinned } : g)),
          }),
      },
      { label: this.t('重命名'), action: () => this.editGroup(id), disabled: id === 'default' },
      { label: this.t('移到左边'), action: () => reorder(-1) },
      { label: this.t('移到右边'), action: () => reorder(1) },
      {
        label: this.t('删除分组'),
        action: () =>
          this.show(
            this.t('删除分组'),
            `<p>${h(this.t('删除分组说明'))}</p>`,
            () => this.save(removeGroup(this.state, id)),
            this.t('删除'),
          ),
        disabled: id === 'default',
      },
    ])
  }
  private repositoryMenu(repo: Repository, recent: boolean) {
    const groupItems = this.state.groups.map((g) => ({
      label: `${this.t('移至分组')} · ${this.groupName(g.id)}`,
      action: () => {
        void this.moveTab(repo.id, g.id)
      },
    }))
    const shift = (offset: number) => {
      const list = this.state.tabs.filter(
        (r) => r.groupId === repo.groupId && Boolean(r.pinned) === Boolean(repo.pinned),
      )
      const index = list.findIndex((r) => r.id === repo.id)
      const target = index + offset
      if (target < 0 || target >= list.length) return
      const before = offset < 0 ? list[target].id : list[target + 1]?.id
      void this.moveTab(repo.id, repo.groupId, before)
    }
    this.menu(repo.name, [
      ...(recent
        ? []
        : [
            {
              label: this.t(repo.pinned ? '取消固定' : '固定左侧'),
              action: () =>
                void this.save({
                  ...this.state,
                  tabs: this.state.tabs.map((r) =>
                    r.id === repo.id ? { ...r, pinned: !r.pinned } : r,
                  ),
                  recent: this.state.recent.map((r) =>
                    r.root === repo.root ? { ...r, pinned: !repo.pinned } : r,
                  ),
                }),
            },
          ]),
      { label: this.t('打开'), action: () => void this.open(repo), disabled: !native },
      {
        label: this.t('新窗口打开'),
        action: () =>
          void shellApi.newRepositoryWindow(repo.root).catch((error) => this.error(error)),
        disabled: !native,
      },
      {
        label: this.t('重命名'),
        action: () =>
          this.show(
            this.t('重命名'),
            `<label>${h(this.t('名称'))}<input name="name" required maxlength="100" class="text-input" value="${h(repo.name)}"></label>`,
            async (form) => {
              const name = String(new FormData(form).get('name') || '').trim()
              await this.save({
                ...this.state,
                tabs: this.state.tabs.map((r) => (r.root === repo.root ? { ...r, name } : r)),
                recent: this.state.recent.map((r) => (r.root === repo.root ? { ...r, name } : r)),
              })
            },
            this.common('应用配置'),
          ),
      },
      {
        label: this.t('删除项目'),
        disabled: !native,
        action: () => {
          void import('./workspace-delete')
            .then(({ deleteRepository }) =>
              deleteRepository(repo, {
                t: this.t,
                show: (...args) => this.show(...args),
                receive: (workspace) => {
                  this.receiveWorkspace(workspace)
                  this.options.render()
                },
              }),
            )
            .catch((error) => this.error(error))
        },
      },
      ...groupItems,
      ...(recent
        ? [
            {
              label: this.t('从最近移除'),
              action: () =>
                void this.save({
                  ...this.state,
                  recent: this.state.recent.filter((r) => r.id !== repo.id),
                }),
            },
          ]
        : [
            { label: this.t('移到左边'), action: () => shift(-1) },
            { label: this.t('移到右边'), action: () => shift(1) },
            { label: this.t('关闭标签'), action: () => void this.closeTab(repo.id) },
          ]),
    ])
  }
  private async cloneDialog() {
    try {
      const { openCloneDialog } = await import('./workspace-clone')
      if (this.disposed) return
      openCloneDialog({
        t: this.t,
        show: (...args) => this.show(...args),
        open: (info) => this.open({ ...info, groupId: this.state.activeGroupId }),
        alive: (form) => !this.disposed && form.isConnected,
        error: (error) => this.error(error),
        cancel: (fn) => {
          this.cancelDialogRequest = fn
        },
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
        show: (...args) => this.show(...args),
        menu: (...args) => this.menu(...args),
        error: (error) => this.error(error),
        save: (state) => this.save(state),
        open: (repo) => this.open(repo),
      }).worktrees(repo, anchor)
    } catch (error) {
      this.error(error)
    }
  }
  private menu(title: string, items: import('./shell-menu').ShellMenuItem[], anchor?: PopupAnchor) {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const rect = focused?.getBoundingClientRect()
    const point = this.menuPoint ?? { x: rect?.left || 16, y: rect?.bottom ? rect.bottom + 4 : 120 }
    this.menuPoint = undefined
    const request = ++this.menuRequest
    const render = () => {
      if (this.disposed || request !== this.menuRequest) return
      if (this.nestedMenu && this.dialog) {
        this.parentMenus.push({ dialog: this.dialog, dismiss: this.dismiss })
        this.nestedMenu = false
      } else this.closeDialog()
      this.menuRenderer!(
        {
          current: () => this.dialog,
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
        },
        title,
        items,
        point,
        anchor,
        focused,
      )
    }
    if (this.menuRenderer) render()
    else
      void import('./shell-menu').then(({ renderMenu }) => {
        this.menuRenderer = renderMenu
        render()
      })
  }
  confirm(title: string, message: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.show(
        title,
        `<p>${h(message)}</p>`,
        async () => resolve(true),
        this.t('确定'),
        () => resolve(false),
      )
      this.cancelDialogRequest = () => resolve(false)
    })
  }
  private show(
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    cancelRequest?: () => void,
  ) {
    this.closeDialog()
    const dialog = document.createElement('dialog')
    dialog.className = 'repository-dialog'
    dialog.setAttribute('aria-label', title)
    dialog.innerHTML = `<form><h2>${h(title)}</h2><div class="repository-dialog-body">${body}</div><p class="danger form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button secondary" data-cancel>${h(this.common('取消'))}</button><button type="submit" class="button ${title === this.t('强制删除') ? 'danger' : 'primary'}">${h(button)}</button></div></form>`
    document.body.append(dialog)
    this.dialog = dialog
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
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      if (busy) return
      busy = true
      form
        .querySelectorAll<HTMLButtonElement>('button')
        .forEach((b) => (b.disabled = !(cancelRequest && b.hasAttribute('data-cancel'))))
      void submit(form)
        .then(() => {
          if (this.dialog === dialog) this.closeDialog()
        })
        .catch((error) => {
          form.querySelector('.form-error')!.textContent = this.message(error)
        })
        .finally(() => {
          busy = false
          form.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = false))
          form.dispatchEvent(new Event('gitgt:dialog-idle'))
        })
    })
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
      return sanitizeGitText(JSON.stringify(value))
    }
    return sanitizeGitText(String(error))
  }
  error(error: unknown) {
    const message = this.message(error)
    this.menu(this.t('操作失败'), [
      { label: message, action: () => {} },
      {
        label: this.t('复制错误'),
        action: () =>
          void import('./lib/clipboard')
            .then(({ writeClipboard }) => writeClipboard(message))
            .catch((error) => this.error(error)),
      },
    ])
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
    if (action.startsWith('git:')) {
      window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: action.slice(4) }))
      return
    }
    if (action === 'shell:welcome') this.options.navigate('welcome')
    if (action === 'shell:settings') this.options.navigate('settings')
    if (action === 'shell:open') void this.chooseLocal()
    if (action === 'shell:clone') this.cloneDialog()
    if (action === 'shell:init') void this.initializeRepository()
    if (action === 'shell:scan') void this.scan()
    if (action === 'shell:group') this.editGroup()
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
    this.openEpoch++
    this.unmountGit()
    this.closeDialog()
    this.grants.clear()
    window.removeEventListener('git:busy', this.busyEvent)
    for (const resolve of this.idleWaiters) resolve()
    this.idleWaiters.clear()
  }
}
