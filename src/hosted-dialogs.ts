import { hosted, hostedError, type Group, type Identity, type Project } from './features/hosted/api'
import {
  discoverGitAccounts,
  discoverSshAccounts,
  sameGitAccount,
  sameLogin,
  uniqueAccounts,
  hosts,
  platforms,
  newGitea,
  helperSuffix,
  type SshAccount,
} from './features/hosted/accounts'
import {
  canLookUp,
  catalogPage,
  fullWindow,
  githubScope,
  previousPage,
  type Catalog,
} from './features/hosted/catalog'
import type { Account, Query, Results } from './features/hosted/model'
import type { HostedShell } from './hosted-shell'
import { translate } from './i18n'
import { escapeHtml as h } from './lib/settings'
import { WORKSPACE_LIMITS } from './lib/workspace'
import { checkbox } from './views/controls'
import { icon } from './lib/icons'

function label(a: Account) {
  const user = a.login || a.gitUsername
  const name = user?.includes('@') ? user : '@' + user
  const host = a.host === hosts[a.provider] ? '' : ' · ' + (a.gitHttp ? 'http://' : '') + a.host
  const credential =
    a.login && a.gitUsername && a.login !== a.gitUsername ? ' · ' + a.gitUsername : ''
  return (
    platforms[a.provider] +
    ' · ' +
    name +
    credential +
    (host || (a.path ? ' · ' + a.host : '')) +
    helperSuffix(a)
  )
}
function option(value: string, text: string, selected = false) {
  return `<option value="${h(value)}" ${selected ? 'selected' : ''}>${h(text)}</option>`
}
function field(form: HTMLFormElement, key: string) {
  return form.elements.namedItem(key) as HTMLInputElement
}
function status(form: HTMLFormElement) {
  const error = form.querySelector<HTMLElement>('.form-error')!
  form.querySelector('h2')!.append(error)
  form.classList.add('hosted-form')
  return (message: string, failure = false) => {
    error.classList.toggle('danger', failure)
    error.textContent = message
  }
}
const projectLimit = 256
type Draft = { name: string; account?: string; stale?: boolean; ssh?: SshAccount }
export function manage(controller: HostedShell, id?: string, draft?: Draft) {
  const { state, shell, t } = controller
  const group = state.groups.find((g) => g.id === id)
  if (id && !group) return
  const locale = controller.locale()
  // Discovered identities stay transient until the selected group is saved.
  const available = group ? [...state.accounts] : uniqueAccounts(state.accounts)
  let ssh: SshAccount[] = draft?.ssh ? [draft.ssh] : []
  if (draft?.ssh && draft.account && !available.some((a) => sameLogin(a, draft.ssh!)))
    available.push({ ...draft.ssh, id: draft.account })
  let expired = ''
  const needsAuth = (a?: Identity) => !!a && (!a.source || a.id === expired)
  const sshMatch = (a: Identity) => ssh.find((s) => sameLogin(s, a))
  const current = draft ?? group
  const describe = (a: Identity) =>
    label(a) + (sshMatch(a) ? ' · SSH' : '') + (needsAuth(a) ? ' · ' + t('待授权') : '')
  const choices = (selected?: string) =>
    (group
      ? available
      : uniqueAccounts(
          available,
          available.find((a) => a.id === selected),
        )
    )
      .map((a) => option(a.id, describe(a), a.id === selected))
      .join('')
  const stop = new AbortController()
  let reading: AbortController | undefined
  const cancelRead = () => {
    reading?.abort()
    reading = undefined
  }
  const savedProjects = new Map((group?.projects ?? []).map((p) => [p.id, p]))
  const selected = new Map(savedProjects)
  const form = shell.show(
    group ? t('展示列表') : t('添加远程分组'),
    `
  <label>${h(t('分组名称'))}<input class="text-input" name="group" autofocus maxlength="100" required value="${h(current?.name ?? '')}"></label>
  <div class="hosted-account">
    <div class="hosted-row"><span>${h(t('平台账号'))}</span>${group ? '' : `<small role="status" data-probing>SSH · ${h(t('加载中'))}</small><button type="button" class="text-button" data-gitea>${h(t('添加Gitea账号'))}</button>`}</div>
    <div class="hosted-row" data-choices>
      <select name="account" aria-label="${h(t('平台账号'))}" ${!available.length || group ? 'disabled' : ''}>${choices(current?.account) || option('', t('读取认证'))}</select>
      <button type="button" class="button secondary" data-load ${available.length ? '' : 'hidden'}>${icon('refresh', 14)}${h(group ? t('同步仓库') : t('检测仓库'))}</button>
    </div>
  </div>
  <section data-catalog>
    <div class="hosted-row hosted-scopes" role="group" aria-label="${h(t('仓库'))}">
      <button type="button" data-count data-scope="all"></button>
      <button type="button" data-scope="owned"></button>
      <button type="button" data-scope="shared"></button>
      <button type="button" data-scope="organizations"></button>
      <button type="button" data-saved title="${h(t('已选项目'))}"></button>
    </div>
    <div class="hosted-row">
      <label class="checkbox-label">${checkbox('all', '', false, t('全选'))}${h(t('全选'))}</label>
      <div data-org-choice hidden><select name="org" aria-label="${h(t('选择组织'))}"></select></div>
      <input name="search" class="text-input" type="search" maxlength="256" aria-label="${h(t('搜索仓库'))}">
      <button type="button" class="button secondary" data-find hidden>${h(t('搜索可见项目'))}</button>

    </div>
    <div class="hosted-projects"></div>
    <div class="hosted-row" data-pagination>
      <button type="button" class="text-button" data-prev>${h(t('上一页'))}</button>
      <span data-page></span>
      <button type="button" class="text-button" data-next></button>
    </div>
  </section>`,
    async () => {
      message('', true)
      const name = field(form, 'group').value.trim()
      if (locked() || !currentRevision()) throw new Error(t('远程已变更'))
      const names = [...shell.state.groups, ...state.groups.filter((g) => g !== group)]
      if (!name || name === t('默认分组') || names.some((g) => g.name === name))
        throw new Error(t('分组名错误'))
      const value: Group = {
        ...group,
        id: group?.id ?? crypto.randomUUID(),
        name,
        account: account.value,
        projects: [...selected.values()],
      }
      const groups = group
        ? state.groups.map((g) => (g === group ? value : g))
        : [...state.groups, value]
      const projects = groups.flatMap((g) => g.projects)
      if (
        groups.length > WORKSPACE_LIMITS.groups ||
        projects.filter((p) => !p.hidden).length > WORKSPACE_LIMITS.tabs ||
        projects.length > projectLimit
      )
        throw new Error(t('远程数量限制'))
      if (!account.value || (!group && !value.projects.length)) throw new Error(t('检测仓库'))
      const identity = available.find((a) => a.id === account.value)
      if (!identity?.login || !identity.source) throw new Error(t('检测仓库'))
      const accounts = state.accounts.some((a) => a.id === identity.id)
        ? state.accounts
        : [...state.accounts, identity]
      if (accounts.length > 32) throw new Error(t('远程数量限制'))
      cancelRead()
      await controller.save({ ...state, accounts, groups })
      if (!group && form.isConnected) controller.navigate(value.id)
    },
    group ? translate(locale, '保存供应商') : t('创建'),
    () => {
      cancelRead()
      stop.abort()
    },
  )
  const message = status(form)
  const account = field(form, 'account')
  const search = field(form, 'search')
  const all = field(form, 'all')
  const button = (key: string) => form.querySelector<HTMLButtonElement>(`[data-${key}]`)!
  const load = button('load'),
    saved = button('saved'),
    prev = button('prev'),
    next = button('next'),
    find = button('find')
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const rows = form.querySelector<HTMLElement>('.hosted-projects')!
  const catalog = form.querySelector<HTMLElement>('[data-catalog]')!
  const identity = () => available.find((a) => a.id === account.value)
  const openSettings = (createGitea = false) => {
    const name = field(form, 'group').value
    const chosen = identity()
    const target = chosen && !chosen.login ? (sshMatch(chosen) ?? chosen) : chosen
    void controller.settings(createGitea ? newGitea : target, (saved) => {
      if (group) return manage(controller, group.id, { name, account: group.account })
      manage(controller, undefined, {
        name,
        account: saved ?? chosen?.id,
        ssh: !saved && chosen ? sshMatch(chosen) : undefined,
      })
    })
  }
  if (!group) button('gitea').onclick = () => openSettings(true)
  const currentRevision = () => {
    if (controller.state.revision === state.revision) return true
    // Never carry project IDs over to another user's account after a window edit.
    if (
      !group &&
      state.accounts.some((a) => a.id === account.value) &&
      !controller.state.accounts.some((a) => a.id === account.value)
    ) {
      manage(controller, undefined, { name: field(form, 'group').value, stale: true })
    }
    return false
  }
  let loaded: Catalog | undefined
  let lookup: Catalog | undefined
  let savedRows: Project[] | undefined
  type Scope = 'all' | 'owned' | 'shared' | 'organizations'
  let scope: Scope = 'all'
  const scopes = [...form.querySelectorAll<HTMLButtonElement>('[data-scope]')]
  const organization = form.querySelector<HTMLSelectElement>('select[name=org]')!
  const orgChoice = form.querySelector<HTMLElement>('[data-org-choice]')!
  let memberships: (Results['organizations'] & { page: number }) | undefined
  // Remember one organization in this picker only. It shares the lookup
  // window with exact searches and never enters the saved account catalog.
  let lastOrg: { name: string; list?: Catalog } | undefined
  const clearChoices = () => {
    memberships = lastOrg = lookup = undefined
    organization.replaceChildren()
  }
  let directoryRequest: AbortController | undefined
  const cancelDirectory = () => {
    directoryRequest?.abort()
    directoryRequest = undefined
  }
  stop.signal.addEventListener('abort', cancelDirectory, { once: true })
  const orgSearch = () =>
    scope === 'organizations' && lookup?.search.endsWith('/') ? lookup.search.slice(0, -1) : ''
  const countLabel = (title: string, n: number) =>
    h(title) + ' <span class="group-count">' + n + '</span>'
  let visible: Project[] = []
  // A cold directory read may be waiting for the OS keychain. Editing the
  // group's saved projects does not depend on the platform responding.
  const locked = () => !!reading && !(group && savedRows && !loaded)
  let localMatches = new Set<string>()
  let localRequest = 0
  const isChosen = (p: Project) => selected.has(p.id) && !selected.get(p.id)?.hidden
  const count = () => {
    const busy = !!reading
    if (!group) button('gitea').disabled = busy
    const blockEdits = locked()
    const n = visible.filter(isChosen).length
    all.checked = n > 0 && n === visible.length
    all.indeterminate = n > 0 && n < visible.length
    all.disabled = !visible.length || blockEdits
    const size = [...selected.values()].filter((p) => !p.hidden).length
    saved.innerHTML = countLabel(t('已选仓库'), size)
    for (const item of scopes) item.disabled = busy && !loaded
    organization.disabled = busy || !!directoryRequest
    saved.disabled = busy || !loaded || (!savedRows && !selected.size)
    saved.setAttribute('aria-pressed', String(!!savedRows))
    submit.disabled = blockEdits || !account.value || (!group && !size)
    load.disabled = busy || !account.value
    const authorize = needsAuth(identity())
    load.querySelector('svg')!.toggleAttribute('hidden', authorize)
    load.lastChild!.textContent = t(authorize ? '前往授权' : group ? '同步仓库' : '检测仓库')
    account.disabled = busy || !!group || !available.length
    find.disabled = prev.disabled = next.disabled = busy
    search.disabled = blockEdits
    rows.toggleAttribute('inert', blockEdits)
  }
  const emptyLabel = () => {
    if (directoryRequest || reading) return t('加载中')
    if (scope !== 'organizations' || search.value) return t('没有匹配仓库')
    if (!orgSearch() && memberships?.items.length) return t('选择组织')
    return t('组织授权说明')
  }
  const renderRows = () => {
    rows.innerHTML =
      visible
        .map(
          (p) =>
            `<label class="hosted-row">${checkbox('project', p.id, isChosen(p), p.path)}<span title="${h(p.path)}">${(selected.get(p.id) ?? savedProjects.get(p.id))?.pinned ? icon('pin', 13) : ''}<span class="hosted-owner">${h(p.path.slice(0, p.path.lastIndexOf('/') + 1))}</span>${h(p.path.slice(p.path.lastIndexOf('/') + 1))}</span><small data-local="${h(p.id)}" ${localMatches.has(p.id) ? '' : 'hidden'}>${h(t('已有本地'))}</small></label>`,
        )
        .join('') || `<small role="status" class="hosted-empty">${h(emptyLabel())}</small>`
    count()
  }
  const draw = () => {
    const list = lookup ?? loaded
    const items = savedRows ?? list?.projects ?? []
    const query = search.value.trim()
    const gitlab = identity()?.provider === 'gitlab'
    const github = loaded?.github
    const stats = loaded && githubScope(loaded, identity()!.login)
    const selectedOrg = orgSearch()
    const filter = lookup && !selectedOrg ? '' : query.toLowerCase()
    const owner = identity()?.login.toLowerCase() + '/'
    const orgIds = new Set(github?.organizations)
    visible = items.filter((p) => {
      const path = p.path.toLowerCase()
      if (!path.includes(filter)) return false
      if (savedRows || lookup || scope === 'all') return true
      if (scope === 'organizations') return orgIds.has(p.id)
      if (scope === 'owned') return path.startsWith(owner)
      return !path.startsWith(owner) && !orgIds.has(p.id)
    })
    catalog.hidden = !loaded && !items.length
    const orgMode = scope === 'organizations' && !savedRows
    const orgName =
      orgMode && !selectedOrg && /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i.test(query)
    search.placeholder = t(
      orgMode && !selectedOrg
        ? '搜索组织'
        : !savedRows && (list?.more || (list?.first ?? 1) > 1)
          ? '已加载范围'
          : '搜索仓库',
    )
    search.title =
      savedRows || gitlab || selectedOrg ? '' : t(orgMode ? '搜索组织' : '远程路径查找')
    find.hidden = !!savedRows || !!lookup || (!orgName && !canLookUp(query, gitlab))
    find.textContent = t(orgName ? '查找组织' : '搜索可见项目')
    const counts = {
      all: [
        loaded && (loaded.first > 1 || loaded.more) ? t('当前页') : t('已加载仓库'),
        loaded?.projects.length,
      ],
      owned: [t('个人仓库'), stats?.owned],
      shared: [t('协作仓库'), stats?.shared],
      organizations: [t('组织仓库'), selectedOrg ? lookup?.projects.length : stats?.organizations],
    } as const
    for (const item of scopes) {
      const key = item.dataset.scope as Scope
      const [label, n] = counts[key]
      item.hidden = n === undefined
      item.setAttribute('aria-pressed', String(!savedRows && key === scope))
      item.innerHTML = countLabel(label, n ?? 0)
    }
    orgChoice.hidden = !orgMode || !organization.options.length
    const paging = form.querySelector<HTMLElement>('[data-pagination]')!
    paging.hidden = !!savedRows || !list || (!list.more && list.first === 1)
    prev.hidden = !list || list.first === 1
    next.hidden = !list?.more
    next.textContent = t(list && fullWindow(list) ? '下一页' : '加载更多仓库')
    form.querySelector<HTMLElement>('[data-page]')!.textContent =
      list && list.first > 1
        ? list.first === list.page
          ? String(list.page)
          : list.first + '–' + list.page
        : ''
    renderRows()
  }
  let linkedProjects: Project[] | undefined
  const refreshLinks = async () => {
    const item = identity()
    const projects = savedRows ?? (lookup ?? loaded)?.projects
    if (linkedProjects === projects) return
    linkedProjects = projects
    const seq = ++localRequest
    localMatches.clear()
    if (!item || !projects?.length) return
    const result = await controller.localCopies(item, projects)
    if (seq !== localRequest || !form.isConnected) return
    localMatches = new Set(result.keys())
    // Do not replace focused checkboxes when an asynchronous badge arrives.
    for (const badge of rows.querySelectorAll<HTMLElement>('[data-local]'))
      badge.hidden = !localMatches.has(badge.dataset.local!)
  }
  const updateList = () => {
    void refreshLinks()
    rows.scrollTop = 0
    draw()
  }
  const toggle = (projects: Project[], on: boolean) => {
    if (on && selected.size + projects.filter((p) => !selected.has(p.id)).length > projectLimit) {
      message(t('远程数量限制'), true)
      return false
    }
    for (const p of projects) {
      if (on)
        selected.set(p.id, {
          ...(selected.get(p.id) ?? savedProjects.get(p.id)),
          ...p,
          hidden: false,
        })
      else selected.delete(p.id)
    }
    return true
  }
  all.onchange = () => {
    toggle(visible, all.checked)
    renderRows()
  }
  rows.onchange = (e) => {
    const input = e.target as HTMLInputElement
    const p = visible.find((p) => p.id === input.value)
    if (p && !toggle([p], input.checked)) input.checked = false
    count()
  }
  const accountOptions = () => {
    account.innerHTML = choices(account.value || current?.account) || option('', t('缺少认证'))
    form.querySelector<HTMLElement>('[data-choices]')!.hidden = !available.length
    load.hidden = !available.length
    if (!available.length) {
      const setup = document.createElement('button')
      setup.type = 'button'
      setup.className = 'text-button'
      setup.dataset.auth = ''
      setup.textContent = t('点击配置认证')
      form.querySelector('.hosted-account .hosted-row')!.append(setup)
      setup.onclick = () => openSettings()
    }
    count()
  }
  const describeList = (list: Catalog, login: string) => {
    const scope = githubScope(list, login)
    const user = '@' + login
    if (list.publicRead) return message(t('仅显示公开仓库'))
    if (scope?.sso || list.restricted || scope?.restricted)
      return message(user + ' · ' + t(scope?.sso ? '组织单点登录' : '仓库授权范围'), true)
    message('')
  }
  const resetDirectory = (item: Identity) => {
    cancelRead()
    cancelDirectory()
    controller.rememberCatalog(item)
    loaded = undefined
    scope = 'all'
    clearChoices()
    selected.clear()
    for (const [id, project] of savedProjects) selected.set(id, project)
    savedRows = group?.projects
    search.value = ''
    updateList()
  }
  const finishRead = () => {
    if (!form.isConnected) return
    if (visible.length) count()
    else renderRows()
  }
  // A platform read may wait for the system credential prompt. Do not
  // interrupt it, start another request or retain a timer after cancellation.
  const readDirectory = async <K extends 'repositories' | 'organizations'>(
    operation: K,
    params: Query,
    signal: AbortSignal,
  ) => {
    const timer = window.setTimeout(() => {
      if (form.isConnected && !signal.aborted) message(t('等待账号读取'))
    }, 6000)
    const clear = () => window.clearTimeout(timer)
    signal.addEventListener('abort', clear, { once: true })
    try {
      return await hosted(operation, params, signal)
    } finally {
      clear()
      signal.removeEventListener('abort', clear)
    }
  }
  const query = async (page: number, term = '') => {
    const initial = identity()
    if (!initial || reading) return
    const org = initial.provider === 'github' && term.endsWith('/') ? term.slice(0, -1) : ''
    cancelDirectory()
    let item: Identity = initial
    if (!currentRevision()) return message(t('远程已变更'), true)
    if (org && page === 1) {
      lastOrg = { name: org }
      if (lookup) {
        lookup = undefined
        updateList()
      }
    } else if (term && !org && lastOrg) lastOrg.list = undefined
    const request = new AbortController()
    reading = request
    count()
    message(t('加载中'))
    try {
      for (;;) {
        const result = await readDirectory(
          'repositories',
          {
            account: item,
            page,
            search: org ? undefined : term || undefined,
            organization: org || undefined,
            publicOnly: org && page > 1 && lookup?.search === term ? lookup.publicRead : undefined,
          },
          request.signal,
        )
        if (!form.isConnected || request.signal.aborted || item !== identity()) return
        if (!currentRevision()) return message(t('远程已变更'), true)
        if (item.login) {
          if (!sameLogin(item, result.account)) throw 'auth'
        } else {
          const verified = result.account
          if (!verified?.login || !sameGitAccount(item, verified)) throw 'auth'
          const index = available.indexOf(item)
          item = { ...verified, id: item.id }
          available[index] = item
          accountOptions()
        }
        const list = catalogPage(term ? lookup : loaded, result, page, term)
        for (const row of list.projects) {
          const old = selected.get(row.id)
          if (old) selected.set(row.id, { ...old, path: row.path })
        }
        if (!term) {
          loaded = list
          controller.rememberCatalog(item, list)
        }
        lookup = term ? list : undefined
        if (org) lastOrg = { name: org, list }
        if (page === 1 && ((!term && !savedRows) || org)) search.value = ''
        if (org) updateChoices()
        savedRows = undefined
        if (!list.github || !list.more || fullWindow(list)) {
          describeList(list, item.login)
          updateList()
          break
        }
        // Show progress for slow connections. A failed continuation leaves a usable
        // partial list and the next button retries just the missing page.
        localRequest++
        linkedProjects = undefined
        localMatches.clear()
        draw()
        message(t('加载中') + ' · ' + list.projects.length)
        page++
      }
    } catch (error) {
      if (!request.signal.aborted && form.isConnected && item === identity()) {
        if (error === 'auth' || error === 'credential' || (!term && error === 'denied')) {
          expired = item.id
          resetDirectory(item)
        } else if (org && (error === 'denied' || error === 'missing')) {
          lookup = lastOrg = undefined
          search.value = ''
          updateList()
        } else void refreshLinks()
        if (org) updateChoices()
        message(hostedError(error, locale), true)
      }
    } finally {
      if (reading === request) {
        reading = undefined
        finishRead()
      }
    }
  }
  const updateChoices = () => {
    const ids = new Set(loaded?.github?.organizations)
    const names = new Map<string, string>()
    for (const p of loaded?.projects ?? [])
      if (ids.has(p.id)) {
        const name = p.path.split('/')[0]
        names.set(name.toLowerCase(), name)
      }
    for (const name of memberships?.items ?? []) names.set(name.toLowerCase(), name)
    const selected = orgSearch()
    if (selected) names.set(selected.toLowerCase(), selected)
    const options = [...names.values()].sort((a, b) => a.localeCompare(b))
    organization.innerHTML =
      options.length || memberships?.more || (memberships?.page ?? 1) > 1
        ? option('', t('选择组织')) +
          options.map((name) => option(name, name, selected === name)).join('') +
          ((memberships?.page ?? 1) > 1 ? option('<', t('上一页')) : '') +
          (memberships?.more ? option('>', t('更多组织')) : '')
        : ''
    orgChoice.hidden = scope !== 'organizations' || !organization.options.length
  }
  const directory = async (page = 1) => {
    const item = identity()
    if (!item || reading || directoryRequest || item.provider !== 'github') return
    const request = new AbortController()
    directoryRequest = request
    message(t('加载中'))
    draw()
    try {
      const result = await readDirectory(
        'organizations',
        { account: item, page, publicOnly: memberships?.publicOnly },
        request.signal,
      )
      if (request.signal.aborted || !form.isConnected || identity() !== item) return
      if (!currentRevision()) return message(t('远程已变更'), true)
      memberships = { ...result, page }
      if (loaded) describeList(loaded, item.login)
      // A single discovered organization is unambiguous when the account list
      // contains no organization projects. Never enumerate every organization's repos.
      if (
        page === 1 &&
        !result.more &&
        result.items.length === 1 &&
        !loaded?.github?.organizations.length &&
        !search.value
      ) {
        directoryRequest = undefined
        updateChoices()
        await query(1, result.items[0] + '/')
      }
    } catch (error) {
      if (!request.signal.aborted && form.isConnected) {
        if (error === 'auth' || error === 'credential') {
          expired = item.id
          resetDirectory(item)
        }
        message(hostedError(error, locale), true)
      }
    } finally {
      if (directoryRequest === request) {
        directoryRequest = undefined
        updateChoices()
        finishRead()
      }
    }
  }
  const chooseScope = (value: Scope, mode?: 'saved' | 'clearOrg') => {
    if (!loaded) return
    cancelRead()
    cancelDirectory()
    if (mode === 'clearOrg') lastOrg = undefined
    scope = value
    savedRows = mode === 'saved' ? [...selected.values()] : undefined
    lookup = scope === 'organizations' ? lastOrg?.list : undefined
    search.value = ''
    describeList(lookup ?? loaded, identity()!.login)
    if (scope === 'organizations') updateChoices()
    updateList()
    if (scope === 'organizations' && !lookup && mode !== 'clearOrg') {
      if (lastOrg) void query(1, lastOrg.name + '/')
      else if (!memberships) void directory()
    }
  }
  for (const item of scopes)
    item.onclick = () => {
      const nextScope = item.dataset.scope as Scope
      const keepOrg = orgSearch() || reading || directoryRequest
      if (scope === 'organizations' && nextScope === scope && keepOrg) return
      chooseScope(nextScope)
    }
  organization.onchange = () => {
    const name = organization.value
    if (name === '>' || name === '<') {
      updateChoices()
      void directory((memberships?.page ?? 1) + (name === '>' ? 1 : -1))
    } else if (name) void query(1, name + '/')
    else chooseScope('organizations', 'clearOrg')
  }
  load.onclick = () => {
    if (needsAuth(identity())) return openSettings()
    scope = 'all'
    clearChoices()
    draw()
    void query(1)
  }
  const searchRemote = () => {
    if (!find.hidden && !reading) {
      const text = search.value.trim()
      void query(1, scope === 'organizations' && !text.includes('/') ? text + '/' : text)
    }
  }
  find.onclick = searchRemote
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      searchRemote()
    }
  }
  search.oninput = () => {
    if (lookup && !orgSearch()) {
      lookup = undefined
      if (loaded) describeList(loaded, identity()!.login)
      updateList()
    } else {
      rows.scrollTop = 0
      draw()
    }
  }
  prev.onclick = () => {
    const list = lookup ?? loaded
    if (list && list.first > 1) void query(previousPage(list), list.search)
  }
  next.onclick = () => {
    const list = lookup ?? loaded
    if (list?.more) void query(list.page + 1, list.search)
  }
  saved.onclick = () => chooseScope('all', savedRows ? undefined : 'saved')
  const restore = () => {
    cancelRead()
    cancelDirectory()
    scope = 'all'
    clearChoices()
    const item = identity()
    loaded = item && controller.cachedCatalog(item)
    savedRows = loaded ? undefined : group?.projects
    if (group && item && !loaded && !needsAuth(item)) {
      updateList()
      void query(1)
    } else {
      if (loaded?.github && item) describeList(loaded, item.login)
      updateList()
    }
  }
  account.onchange = () => {
    selected.clear()
    message('')
    search.value = ''
    restore()
  }
  controller.watchCredentials(stop.signal, (changed) => {
    const item = identity()
    if (!item || !sameLogin(item, changed)) return
    if (expired === item.id) expired = ''
    resetDirectory(item)
    message(t('远程已变更'), true)
  })
  form.addEventListener('gitgt:dialog-idle', count)
  restore()
  if (draft?.stale) message(t('远程已变更'), true)
  if (!group) {
    const git = discoverGitAccounts(available, stop.signal).catch(() => {
      if (form.isConnected) message(t('读取认证失败'), true)
      return []
    })
    const probes = discoverSshAccounts(stop.signal)
    const addAccounts = (found: Account[]) => {
      if (!form.isConnected || stop.signal.aborted) return
      for (const item of found) {
        if (!available.some((a) => sameLogin(a, item) || sameGitAccount(a, item)))
          available.push({ ...item, id: crypto.randomUUID() })
      }
      accountOptions()
    }
    void git.then((found) => {
      if (found.length) addAccounts(found)
    })
    void Promise.all([git, probes]).then(([, identities]) => {
      if (!form.isConnected || stop.signal.aborted) return
      form.querySelector('[data-probing]')?.remove()
      ssh = [...ssh, ...identities]
      if (identities.length || !available.length) addAccounts(identities)
    })
  }
}
