export type RefVisibility = 'none' | 'local' | 'all'
export type RepositoryView = {
  scope?: 'all' | 'local' | 'current' | 'branch'
  remoteSource?: string
  branch?: string
  remote?: boolean
  tags?: boolean
  remoteMode?: RefVisibility
  tagMode?: RefVisibility
  ascending?: boolean
  stagedTree?: boolean
  changesTree?: boolean
  branchTree?: boolean
  pushAfterCommit?: boolean
}
export const DEFAULT_REPOSITORY_VIEW = {
  pushAfterCommit: true,
} satisfies Pick<RepositoryView, 'pushAfterCommit'>
export function normalizeRepositoryViews(value: unknown): Record<string, RepositoryView> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, RepositoryView> = {}
  for (const [root, raw] of Object.entries(value).slice(-32)) {
    if (
      !root ||
      root.length > 2048 ||
      /[\x00-\x1f]/.test(root) ||
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw)
    )
      continue
    const source = raw as Record<string, unknown>,
      view: RepositoryView = {}
    for (const key of [
      'remote',
      'tags',
      'ascending',
      'stagedTree',
      'changesTree',
      'branchTree',
    ] as const)
      if (typeof source[key] === 'boolean') view[key] = source[key]
    view.pushAfterCommit =
      typeof source.pushAfterCommit === 'boolean'
        ? source.pushAfterCommit
        : DEFAULT_REPOSITORY_VIEW.pushAfterCommit
    for (const key of ['remoteMode', 'tagMode'] as const)
      if (['none', 'local', 'all'].includes(String(source[key])))
        view[key] = source[key] as RefVisibility
    if (['all', 'local', 'current', 'branch'].includes(String(source.scope)))
      view.scope = source.scope as RepositoryView['scope']
    for (const key of ['branch', 'remoteSource'] as const) {
      const value = source[key]
      if (typeof value === 'string' && value.length <= 1024 && !/[\x00-\x1f]/.test(value))
        view[key] = value
    }
    result[root] = view
  }
  return result
}
