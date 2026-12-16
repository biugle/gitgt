export type Repository = {
  id: string
  root: string
  name: string
  groupId: string
  isWorktree: boolean
  parentRoot?: string
  pinned?: boolean
}
type RepositoryGroup = { id: string; name: string; pinned?: boolean }
type RecentRepository = Repository & { openedAt: number }
export type Workspace = {
  groups: RepositoryGroup[]
  tabs: Repository[]
  recent: RecentRepository[]
  activeGroupId: string
}
export const WORKSPACE_LIMITS = { groups: 32, tabs: 64, recent: 100, pathLength: 4096 } as const
export function emptyWorkspace(): Workspace {
  return { groups: [{ id: 'default', name: '' }], tabs: [], recent: [], activeGroupId: 'default' }
}
/** All known projects in recent-first order, with open tabs filling any missing records. */
export function knownRepositories(state: Workspace): Repository[] {
  const byRoot = new Map<string, Repository>(state.recent.map((repo) => [repo.root, repo]))
  for (const repo of state.tabs) if (!byRoot.has(repo.root)) byRoot.set(repo.root, repo)
  return [...byRoot.values()]
}
function text(value: unknown, max = 100): value is string {
  return typeof value === 'string' && value.length <= max && !/[\x00-\x1f]/.test(value)
}
export function normalizeWorkspace(value: unknown): Workspace {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyWorkspace()
  const raw = value as Record<string, unknown>
  const groups = emptyWorkspace().groups
  for (const item of Array.isArray(raw.groups) ? raw.groups : []) {
    if (!item || typeof item !== 'object') continue
    const g = item as Record<string, unknown>
    if (g.id === 'default') {
      groups[0].pinned = g.pinned === true
      if (text(g.name)) groups[0].name = g.name.trim()
      continue
    }
    if (
      text(g.id) &&
      g.id &&
      g.id !== 'default' &&
      text(g.name) &&
      g.name.trim() &&
      !groups.some((x) => x.id === g.id) &&
      groups.length < WORKSPACE_LIMITS.groups
    )
      groups.push({ id: g.id, name: g.name.trim(), pinned: g.pinned === true })
  }
  if (Array.isArray(raw.groups)) {
    const order = raw.groups.map((g) =>
      g && typeof g === 'object' ? (g as Record<string, unknown>).id : null,
    )
    groups.sort(
      (a, b) =>
        (order.indexOf(a.id) < 0 ? 0 : order.indexOf(a.id)) -
        (order.indexOf(b.id) < 0 ? 0 : order.indexOf(b.id)),
    )
  }
  const ids = new Set(groups.map((g) => g.id))
  const repositories = (items: unknown, limit: number): RecentRepository[] => {
    const result: RecentRepository[] = []
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      if (
        !text(r.root, WORKSPACE_LIMITS.pathLength) ||
        !r.root ||
        result.some((x) => x.root === r.root) ||
        result.length >= limit
      )
        continue
      // Imported action identifiers are rebuilt from unique repository paths.
      const id = r.root
      result.push({
        id,
        root: r.root,
        name:
          text(r.name) && r.name ? r.name : r.root.split(/[\\/]/).filter(Boolean).at(-1) || r.root,
        groupId: text(r.groupId) && ids.has(r.groupId) ? r.groupId : 'default',
        isWorktree: r.isWorktree === true,
        pinned: r.pinned === true,
        ...(text(r.parentRoot, WORKSPACE_LIMITS.pathLength) && r.parentRoot
          ? { parentRoot: r.parentRoot }
          : {}),
        openedAt: typeof r.openedAt === 'number' && Number.isFinite(r.openedAt) ? r.openedAt : 0,
      })
    }
    return result
  }
  const tabs = repositories(raw.tabs, WORKSPACE_LIMITS.tabs).map(
    ({ openedAt: _openedAt, ...r }) => r,
  )
  const recent = repositories(raw.recent, WORKSPACE_LIMITS.recent)
    .map((r) => ({ ...r, id: tabs.find((t) => t.root === r.root)?.id || r.id }))
    .sort((a, b) => b.openedAt - a.openedAt)
  return {
    groups,
    tabs,
    recent,
    activeGroupId:
      text(raw.activeGroupId) && ids.has(raw.activeGroupId) ? raw.activeGroupId : 'default',
  }
}
/** Select the most recently opened repository that is still an open tab. */
export function lastUsedOpenRepository(state: Workspace): Repository | null {
  const openRoots = new Set(state.tabs.map((tab) => tab.root))
  const mostRecent = state.recent.find((repository) => openRoots.has(repository.root))
  return (
    (mostRecent && state.tabs.find((repository) => repository.root === mostRecent.root)) ??
    state.tabs.at(-1) ??
    null
  )
}
export function rememberRepository(
  state: Workspace,
  repo: Repository,
  now = Date.now(),
): Workspace {
  const existing = state.tabs.find((t) => t.root === repo.root)
  const previous = existing ?? state.recent.find((r) => r.root === repo.root)
  const normalized = {
    ...repo,
    id: existing?.id ?? repo.id,
    pinned: repo.pinned ?? previous?.pinned ?? false,
  }
  const tabs = existing
    ? state.tabs.map((t) => (t.root === repo.root ? normalized : t))
    : [...state.tabs, normalized]
  if (tabs.length > WORKSPACE_LIMITS.tabs) throw new Error('Maximum open repository count reached')
  return {
    ...state,
    tabs,
    activeGroupId: normalized.groupId,
    recent: [
      { ...normalized, openedAt: now },
      ...state.recent.filter((r) => r.root !== repo.root),
    ].slice(0, WORKSPACE_LIMITS.recent),
  }
}
/** Remove a project from remembered workspace records after an explicit destructive removal. */
export function forgetRepository(state: Workspace, root: string): Workspace {
  return {
    ...state,
    tabs: state.tabs.filter((repository) => repository.root !== root),
    recent: state.recent.filter((repository) => repository.root !== root),
  }
}
export function moveRepository(
  state: Workspace,
  id: string,
  groupId: string,
  beforeId?: string,
): Workspace {
  if (!state.groups.some((g) => g.id === groupId)) return state
  const repo = state.tabs.find((t) => t.id === id)
  if (!repo || id === beforeId) return state
  const tabs = state.tabs.filter((t) => t.id !== id)
  const index = beforeId ? tabs.findIndex((t) => t.id === beforeId && t.groupId === groupId) : -1
  tabs.splice(index < 0 ? tabs.length : index, 0, { ...repo, groupId })
  return {
    ...state,
    tabs,
    recent: state.recent.map((r) => (r.root === repo.root ? { ...r, groupId } : r)),
  }
}
/** Reorder an open project tab without changing its group. */
export function reorderRepository(state: Workspace, id: string, beforeId?: string): Workspace {
  const repo = state.tabs.find((tab) => tab.id === id)
  return repo ? moveRepository(state, id, repo.groupId, beforeId) : state
}
export function removeGroup(state: Workspace, id: string): Workspace {
  if (id === 'default') return state
  return {
    ...state,
    groups: state.groups.filter((g) => g.id !== id),
    tabs: state.tabs.map((t) => (t.groupId === id ? { ...t, groupId: 'default' } : t)),
    recent: state.recent.map((t) => (t.groupId === id ? { ...t, groupId: 'default' } : t)),
    activeGroupId: state.activeGroupId === id ? 'default' : state.activeGroupId,
  }
}
