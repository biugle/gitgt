import { create } from 'zustand'
type Root = { id: string; name: string; isGitRepo: boolean }
export const useWorkspace = create<{
  roots: Root[]
  activeRootId: string | null
  setActiveRoot: (id: string) => void
  setGitRepo: (id: string, value: boolean) => boolean
}>((set, get) => ({
  roots: [],
  activeRootId: null,
  setActiveRoot: (activeRootId) => set({ activeRootId }),
  setGitRepo: (id, isGitRepo) => {
    const current = get().roots.find((root) => root.id === id)
    if (!current || current.isGitRepo === isGitRepo) return false
    set({ roots: get().roots.map((root) => (root.id === id ? { ...root, isGitRepo } : root)) })
    return true
  },
}))
