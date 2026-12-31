export type RefVisibility = 'none' | 'local' | 'all'
export const FILE_VIEW_MODES = ['list', 'tree', 'group'] as const
export type FileViewMode = (typeof FILE_VIEW_MODES)[number]
export function isFileViewMode(value: unknown): value is FileViewMode {
  return FILE_VIEW_MODES.some((mode) => mode === value)
}
export type RepositoryView = {
  scope?: 'all' | 'local' | 'current' | 'branch'
  remoteSource?: string
  branch?: string
  remote?: boolean
  tags?: boolean
  remoteMode?: RefVisibility
  tagMode?: RefVisibility
  ascending?: boolean
  stagedMode?: FileViewMode
  changesMode?: FileViewMode
  historyMode?: FileViewMode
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
    for (const key of ['remote', 'tags', 'ascending', 'branchTree'] as const)
      if (typeof source[key] === 'boolean') view[key] = source[key]
    for (const section of ['staged', 'changes'] as const) {
      const key = `${section}Mode` as const
      const legacy = source[`${section}Tree`]
      if (isFileViewMode(source[key])) view[key] = source[key]
      else if (typeof legacy === 'boolean') view[key] = legacy ? 'tree' : 'list'
    }
    if (isFileViewMode(source.historyMode)) view.historyMode = source.historyMode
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
