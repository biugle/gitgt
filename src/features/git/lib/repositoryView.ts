import { useSettings } from '../store/settings'
import type { RepositoryView } from '../../../shared/repository-views'
/** Persist only an actual user choice, never snapshots, search drafts or commit objects. */
export function useRepositoryView(root: string) {
  const view = useSettings.getState().gitRepositoryViews[root] ?? {}
  const patch = (value: RepositoryView) => {
    const state = useSettings.getState()
    const entries = Object.entries(state.gitRepositoryViews)
      .filter(([path]) => path !== root)
      .slice(-31)
    void state.patch({
      gitRepositoryViews: Object.fromEntries([
        ...entries,
        [root, { ...state.gitRepositoryViews[root], ...value }],
      ]),
    })
  }
  return { view, patch }
}
