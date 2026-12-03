import type { Workspace } from './workspace'

/** A native-open result confirms identity; never guess equivalence from path spelling. */
export function resolveWorkspaceAlias(
  state: Workspace,
  requested: string,
  canonical: string,
): Workspace {
  if (requested === canonical) return state
  const remap = <T extends { id: string; root: string; parentRoot?: string }>(item: T): T => ({
    ...item,
    ...(item.root === requested ? { id: canonical, root: canonical } : {}),
    ...(item.parentRoot === requested ? { parentRoot: canonical } : {}),
  })
  const canonicalTab = state.tabs.find((tab) => tab.root === canonical)
  const tabs = state.tabs.filter((tab) => !canonicalTab || tab.root !== requested).map(remap)
  const seen = new Set<string>()
  const recent = state.recent
    .map(remap)
    .sort((a, b) => b.openedAt - a.openedAt)
    .filter((item) => {
      if (seen.has(item.root)) return false
      seen.add(item.root)
      return true
    })
  return { ...state, tabs, recent }
}
