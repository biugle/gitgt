import type { WorkspaceShell } from './workspace-shell'
import { escapeHtml as h, type Locale } from './lib/settings'
import { icon } from './lib/icons'
import { knownRepositories, type Workspace } from './lib/workspace'
import { repositoryText, type RepositoryKey } from './repository-copy'
import {
  readHosted,
  saveHosted,
  hostedError,
  localLinks,
  type Group,
  type HostedState,
  type Identity,
  type Project,
} from './features/hosted/api'
import { sameLogin } from './features/hosted/accounts'
import type { Catalog } from './features/hosted/catalog'
import type { Account, Repo, RepositoryInfo } from './features/hosted/model'
import { notify } from './shared/notice'
import './hosted-shell.css'

export const platforms = { github: 'GitHub', gitee: 'Gitee', gitlab: 'GitLab' }
type View = ReturnType<typeof import('./features/hosted').mountHosted>
const catalogKey = (a: Identity) =>
  JSON.stringify([a.id, a.provider, a.host, a.login, a.source, a.gitUsername, !!a.gitHttp, a.path])

export class HostedShell {
  state: HostedState = { revision: 0, accounts: [], groups: [] }
  // Keep only two recent picker windows. Never cache selections, lookups or repository contents.
  private catalogs = new Map<string, { list: Catalog; expires: number }>()
  private current = ''
  private tab = ''
  private view?: {
    key: string
    host: HTMLElement
    ui: View
    link?: { workspace: Workspace; repo: Repo }
  }
  private generation = 0
  private disposed = false
  constructor(
    readonly shell: WorkspaceShell,
    readonly locale: () => Locale,
    readonly navigate: (group: string, tab?: string) => void,
    private clone: (info: RepositoryInfo) => void,
  ) {}
  get group() {
    return this.state.groups.find((g) => g.id === this.current)
  }
  get project() {
    return this.group?.projects.find((p) => p.id === this.tab && !p.hidden)
  }
  get title() {
    return this.project?.path || this.group?.name
  }
  t = (key: RepositoryKey) => repositoryText(this.locale(), key)
  select(id: string, tab = '') {
    this.current = id
    this.tab = tab
  }
  private credentialObserver?: (account: Account) => void
  watchCredentials(signal: AbortSignal, observer: (account: Account) => void) {
    this.credentialObserver = observer
    signal.addEventListener(
      'abort',
      () => {
        if (this.credentialObserver === observer) this.credentialObserver = undefined
      },
      { once: true },
    )
  }
  invalidateCredential(account: Account) {
    if (this.disposed) return
    for (const item of this.state.accounts) {
      if (!sameLogin(item, account)) continue
      this.rememberCatalog(item)
      const group = this.group
      const project = this.project
      const host = this.view?.host
      if (group?.account !== item.id || !project || !host) continue
      // Token changes need not change the saved identity or workspace revision.
      // Retire the old generation before resolving the new repository permissions.
      this.release()
      if (host.isConnected) void this.mount(host, group, project)
    }
    this.credentialObserver?.(account)
  }
  cachedCatalog(account: Identity) {
    const entry = this.catalogs.get(catalogKey(account))
    if (entry && entry.expires > Date.now()) return entry.list
  }
  rememberCatalog(account: Identity, list?: Catalog) {
    const key = catalogKey(account)
    this.catalogs.delete(key)
    if (!list || this.disposed) return
    if (this.catalogs.size === 2) this.catalogs.delete(this.catalogs.keys().next().value!)
    this.catalogs.set(key, { list, expires: Date.now() + 300_000 })
  }
  receive(next: HostedState) {
    if (this.disposed || next.revision <= this.state.revision) return
    const keys = new Set(next.accounts.map(catalogKey))
    for (const key of this.catalogs.keys()) if (!keys.has(key)) this.catalogs.delete(key)
    this.state = next
    if (this.current && !this.group) {
      this.navigate('')
      return
    }
    if (!this.project) this.tab = ''
    this.shell.refreshHosted()
  }
  async save(state: HostedState) {
    try {
      this.receive(await saveHosted(state))
    } catch (error) {
      if (error === 'stale') this.receive(await readHosted())
      throw new Error(hostedError(error, this.locale()))
    }
  }
  private async dialog(run: (dialogs: typeof import('./hosted-dialogs')) => void) {
    try {
      const [dialogs, latest] = await Promise.all([import('./hosted-dialogs'), readHosted()])
      if (this.disposed) return
      this.receive(latest)
      run(dialogs)
    } catch {
      if (!this.disposed) notify(this.t('操作失败'), 'error')
    }
  }
  private authView?: () => void
  async settings(account?: Account, back?: (id?: string) => void) {
    if (this.authView || this.disposed) return
    let active = true
    this.authView = () => {
      active = false
    }
    const close = (id?: string) => {
      if (!active) return
      this.catalogs.clear()
      this.authView?.()
      this.authView = undefined
      if (back) void this.dialog(() => back(id))
    }
    try {
      const { mountAuthentication } = await import('./features/git/auth-entry')
      if (!active) return
      this.shell.closeDialog()
      const release = mountAuthentication(this.locale(), account, close)
      this.authView = () => {
        active = false
        release()
      }
    } catch {
      close()
      notify(this.t('操作失败'), 'error')
    }
  }
  manage(id?: string) {
    void this.dialog((m) => m.manage(this, id))
  }
  groupButton(g: Group, active?: string) {
    const account = this.state.accounts.find((a) => a.id === g.account)!
    return `<button class="repository-group" draggable="true" data-hosted-group="${h(g.id)}" aria-pressed="${g.id === active}" title="${h(g.name + ' · ' + account.host + ' / @' + account.login)}">${icon(g.pinned ? 'pin' : 'cloud', 14)}<span class="repository-group-name">${h(g.name)}</span><small>${platforms[account.provider]}</small><span class="group-count">${g.projects.filter((p) => !p.hidden).length}</span></button>`
  }
  titleButton() {
    const title = h(this.title ?? '')
    return `<button class="titlebar-page project-switch" data-hosted-switch aria-haspopup="dialog" aria-label="${h(this.t('打开仓库') + ' · ' + this.group?.name)}" title="${title}">${title}</button>`
  }
  homeButton() {
    const title = h(this.t('分组首页'))
    const selected = !this.project
    const display = h(this.t('展示列表'))
    return `<button class="repository-tab hosted-home-tab" data-hosted-home role="tab" aria-selected="${selected}" data-active="${selected}" title="${title}" aria-label="${title}">${icon('home', 15)}</button><button class="icon-button hosted-list" data-display title="${display}" aria-label="${display}" aria-haspopup="dialog">${icon('listCheck', 15)}</button>`
  }
  tabButton(group: Group, p: Project) {
    const name = p.path.split('/').at(-1)!
    const label = group.projects.some(
      (other) => !other.hidden && other.id !== p.id && other.path.endsWith('/' + name),
    )
      ? p.path
      : name
    const selected = p.id === this.tab
    return `<div class="repository-tab" data-hosted-tab="${h(p.id)}" data-active="${selected}" draggable="true"><button class="repository-tab-open" role="tab" aria-selected="${selected}" title="${h(p.path)}">${icon(p.pinned ? 'pin' : 'hosted', 15)}<span>${h(label)}</span></button><button class="tab-close" title="${h(this.t('关闭标签'))}" aria-label="${h(this.t('关闭标签'))}">${icon('close', 12)}</button></div>`
  }
  private mutate(before: HostedState, group: Group) {
    void this.save({
      ...before,
      groups: before.groups.map((g) => (g.id === group.id ? group : g)),
    }).catch((e) => notify(e.message, 'error'))
  }
  closeActive() {
    if (this.group && this.project) void this.hide(this.group, this.project)
  }
  private async hide(group: Group, project: Project) {
    const before = this.state
    if (
      await this.shell.confirm(this.t('关闭标签') + ' · ' + project.path, this.t('隐藏远程确认'))
    ) {
      this.mutate(before, {
        ...group,
        projects: group.projects.map((p) => (p.id === project.id ? { ...p, hidden: true } : p)),
      })
    }
  }
  private context(e: MouseEvent, group: Group, project?: Project) {
    e.preventDefault()
    const before = this.state
    const pinned = !(project ?? group).pinned
    const pin = () =>
      this.mutate(
        before,
        project
          ? {
              ...group,
              projects: group.projects.map((p) => (p === project ? { ...p, pinned } : p)),
            }
          : { ...group, pinned },
      )
    this.shell.menu(
      project?.path ?? group.name,
      [
        { label: this.t(pinned ? '固定左侧' : '取消固定'), action: pin },
        { label: this.t('展示列表'), action: () => this.manage(group.id) },
        ...(project
          ? [{ label: this.t('关闭标签'), action: () => void this.hide(group, project) }]
          : [
              { label: this.t('重命名'), action: () => this.manage(group.id) },
              {
                label: this.t('删除分组'),
                danger: true,
                action: async () => {
                  if (
                    await this.shell.confirm(
                      this.t('删除分组') + ' · ' + group.name,
                      this.t('移除远程确认'),
                      true,
                    )
                  )
                    await this.save({
                      ...before,
                      groups: before.groups.filter((g) => g.id !== group.id),
                    }).catch((e) => notify(e.message, 'error'))
                },
              },
            ]),
      ],
      undefined,
      { x: e.clientX, y: e.clientY },
    )
  }
  attach(root: HTMLElement, active: boolean) {
    if (!active) {
      this.select('')
      this.release()
    }
    const group = this.group
    if (group) {
      root.querySelector<HTMLElement>('[data-hosted-home]')?.addEventListener('click', () => {
        if (this.project) this.navigate(group.id)
      })
      root
        .querySelector<HTMLElement>('[data-display]')
        ?.addEventListener('click', () => this.manage(group.id))
    }
    let drag: HTMLElement | undefined
    for (const el of root.querySelectorAll<HTMLElement>('[data-hosted-group],[data-hosted-tab]')) {
      const g = el.dataset.hostedGroup
        ? this.state.groups.find((x) => x.id === el.dataset.hostedGroup)
        : group
      if (!g) continue
      const p = g.projects.find((x) => x.id === el.dataset.hostedTab)
      el.addEventListener('contextmenu', (e) => this.context(e, g, p))
      el.addEventListener('click', (e) => {
        if (p && (e.target as Element).closest('.tab-close')) void this.hide(g, p)
        else if (group?.id !== g.id || p?.id !== this.project?.id) this.navigate(g.id, p?.id)
      })
      el.addEventListener('dragstart', (e) => {
        drag = el
        e.dataTransfer?.setData('text/plain', (p ?? g).id)
        el.dataset.dragSource = 'true'
      })
      el.addEventListener('dragend', () => {
        drag = undefined
        delete el.dataset.dragSource
      })
      el.addEventListener('dragover', (e) => {
        if (drag && drag !== el && drag.parentElement === el.parentElement) {
          e.preventDefault()
          el.dataset.dropTarget = 'true'
        }
      })
      el.addEventListener('dragleave', () => delete el.dataset.dropTarget)
      el.addEventListener('drop', (e) => {
        e.preventDefault()
        delete el.dataset.dropTarget
        if (!drag || drag === el || drag.parentElement !== el.parentElement) return
        const id = drag.dataset.hostedTab ?? drag.dataset.hostedGroup
        const rect = el.getBoundingClientRect()
        const before = this.state
        void import('./workspace-drop').then(({ droppedGroups }) => {
          if (p) {
            const projects = droppedGroups(g.projects, id!, p.id, e.clientX, rect)
            if (projects) this.mutate(before, { ...g, projects })
          } else {
            const groups = droppedGroups(before.groups, id!, g.id, e.clientX, rect)
            if (groups)
              void this.save({ ...before, groups }).catch((e) => notify(e.message, 'error'))
          }
        })
      })
    }
    if (!active || !group) return
    root
      .querySelectorAll<HTMLElement>(
        '[data-hosted-group][aria-pressed=true],[data-hosted-tab][data-active=true]',
      )
      .forEach((el) => el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))
    const host = root.querySelector<HTMLElement>('#hosted-host')!
    const project = this.project
    if (!project) {
      this.release()
      this.home(host, group)
      return
    }
    void this.mount(host, group, project)
  }
  visibleProjects(group: Group) {
    return group.projects
      .filter((p) => !p.hidden)
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  }
  private home(host: HTMLElement, group: Group) {
    const account = this.state.accounts.find((a) => a.id === group.account)!
    const projects = this.visibleProjects(group)
    const title = h(group.name)
    const owner = h(`${platforms[account.provider]} · @${account.login} · ${account.host}`)
    const search = h(this.t('搜索仓库'))
    host.innerHTML = `<section class="repository-welcome hosted-home">
      <header class="welcome-heading">
        ${icon('cloud', 36)}
        <div><h1 tabindex="-1"><bdi>${title}</bdi></h1><span title="${owner}">${owner}</span></div>
      </header>
      <div class="recent-heading"><h2>${h(this.t('仓库'))} <span class="group-count" data-total>${projects.length}</span></h2>
        ${projects.length ? `<input type="search" class="text-input" placeholder="${search}" aria-label="${search}">` : ''}
      </div>
      <div class="recent-repositories"></div>
      <p class="recent-empty" role="status">${h(this.t(projects.length ? '没有匹配仓库' : '远程空分组'))}</p>
    </section>`
    const input = host.querySelector('input')
    const rows = host.querySelector<HTMLElement>('.recent-repositories')!
    const total = host.querySelector<HTMLElement>('[data-total]')!
    const empty = host.querySelector<HTMLElement>('.recent-empty')!
    rows.oncontextmenu = (event) => {
      const id = (event.target as Element).closest<HTMLElement>('[data-project]')?.dataset.project
      const item = projects.find((p) => p.id === id)
      if (item) this.context(event, group, item)
    }
    const draw = () => {
      const query = input?.value.trim().toLowerCase() ?? ''
      const matches = projects.filter((p) => p.path.toLowerCase().includes(query))
      total.textContent = (query ? matches.length + ' / ' : '') + projects.length
      empty.hidden = !!matches.length
      rows.innerHTML = matches
        .map((p) => {
          const slash = p.path.lastIndexOf('/')
          return `<div class="recent-repository"><button data-project="${h(p.id)}" title="${h(p.path)}">${icon(p.pinned ? 'pin' : 'hosted', 15)}<span><strong>${h(p.path.slice(slash + 1))}</strong><span class="recent-path">${h(p.path.slice(0, slash))}</span></span></button></div>`
        })
        .join('')
    }
    rows.onclick = (e) => {
      const id = (e.target as Element).closest<HTMLElement>('[data-project]')?.dataset.project
      if (id) this.navigate(group.id, id)
    }
    if (input) input.oninput = draw
    draw()
  }
  private async mount(host: HTMLElement, group: Group, repo: Project) {
    const account = this.state.accounts.find((a) => a.id === group.account)!
    const locale = this.locale()
    const key = JSON.stringify([group.id, account, repo.id, locale])
    if (this.view?.key === key) {
      host.replaceWith(this.view.host)
      const link = this.view.link
      if (link && link.workspace !== this.shell.state) void this.findLocal(link.repo, account.host)
      return
    }
    this.release()
    const generation = this.generation
    host.innerHTML = `<div class="git-loading" role="status">${h(this.t('加载中'))}</div>`
    const live = () => generation === this.generation && !this.disposed
    try {
      const { mountHosted } = await import('./features/hosted')
      if (!live() || !host.isConnected) return
      host.replaceChildren()
      const ui = mountHosted(host, {
        presentation: this.shell.presentation,
        account,
        repo,
        locale,
        onAuth: () => {
          if (live()) void this.settings(account)
        },
        onClone: (info) => {
          if (live()) this.clone(info)
        },
        onRepo: (info) => {
          if (!live() || info.id !== repo.id) return
          const current = this.group
          if (current && this.project?.path !== info.path)
            this.mutate(this.state, {
              ...current,
              projects: current.projects.map((p) =>
                p.id === repo.id ? { ...p, path: info.path } : p,
              ),
            })
          void this.findLocal(info, account.host)
        },
      })
      this.view = { key, host, ui }
    } catch {
      if (live()) host.textContent = this.t('操作失败')
    }
  }
  // A path can disappear from the current workspace while the native read
  // is in flight. Apply the same check to badges and the open action.
  async localCopies(host: string, projects: Repo[]) {
    const copies = new Map<string, string[]>()
    if (!projects.length || !knownRepositories(this.shell.state).length) return copies
    const links = await localLinks(host, projects).catch(() => null)
    if (!links) return copies
    const known = new Set(knownRepositories(this.shell.state).map((r) => r.root))
    for (const [id, roots] of Object.entries(links)) {
      const matches = roots.filter((root) => known.has(root))
      if (matches.length) copies.set(id, matches)
    }
    return copies
  }
  private async findLocal({ id, path }: Repo, host: string) {
    const view = this.view
    if (!view) return
    const link = { workspace: this.shell.state, repo: { id, path } }
    view.link = link
    const active = () => this.view === view && view.link === link
    const matches = async () => {
      const roots = (await this.localCopies(host, [link.repo])).get(id)
      return roots ? knownRepositories(this.shell.state).filter((r) => roots.includes(r.root)) : []
    }
    let pending = false
    const open = async (root: string) => {
      if (pending || !active()) return
      pending = true
      try {
        // A remote can change on disk while the tab or the path menu is open.
        targets = await matches()
        if (!active()) return
        const target = targets.find((r) => r.root === root)
        if (target) await this.shell.open(target)
        else {
          if (!targets.length) view.ui.updateLocal()
          notify(this.t('本地副本已失效'), 'error')
        }
      } finally {
        pending = false
      }
    }
    let targets = await matches()
    if (!active()) return
    if (!targets.length) return view.ui.updateLocal()
    view.ui.updateLocal(() => {
      if (!active() || pending) return
      if (targets.length === 1) void open(targets[0].root)
      else if (targets.length)
        this.shell.menu(
          this.t('打开本地仓库'),
          targets.map((r) => ({
            label: r.name,
            hint: r.root,
            action: () => open(r.root),
          })),
        )
    })
  }
  private release() {
    this.generation++
    this.view?.ui.dispose()
    this.view = undefined
  }
  dispose() {
    this.disposed = true
    this.catalogs.clear()
    this.credentialObserver = undefined
    this.authView?.()
    this.authView = undefined
    this.release()
  }
}
