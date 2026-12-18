import { create } from 'zustand'
type Root = { id: string; name: string; isGitRepo: boolean }
export const useWorkspace = create<{
  roots: Root[]
  activeRootId: string | null
  /** Monotonic identity for the active Git view; invalidates async work from earlier mounts. */
  viewGeneration: number
  setActiveRoot: (id: string) => void
  setGitRepo: (id: string, value: boolean) => boolean
}>((set, get) => ({
  roots: [],
  activeRootId: null,
  viewGeneration: 0,
  setActiveRoot: (activeRootId) =>
    set((state) =>
      state.activeRootId === activeRootId
        ? {}
        : { activeRootId, viewGeneration: state.viewGeneration + 1 },
    ),
  setGitRepo: (id, isGitRepo) => {
    const current = get().roots.find((root) => root.id === id)
    if (!current || current.isGitRepo === isGitRepo) return false
    set({ roots: get().roots.map((root) => (root.id === id ? { ...root, isGitRepo } : root)) })
    return true
  },
}))
