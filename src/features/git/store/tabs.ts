import { create } from 'zustand'
import { api } from '../lib/ipc'
import { useUi } from './ui'
type Tab = { id: string; root: string; kind: 'git-graph' }
export const useTabs = create<{
  tabs: Tab[]
  diffEpoch: Record<string, number>
  close: (id: string, force?: boolean) => Promise<void>
  openGitGraph: (root: string) => void
  openExternalFile: (path: string) => Promise<void>
  bump: (root: string) => void
}>((set, get) => ({
  tabs: [],
  diffEpoch: {},
  close: async (id) => set({ tabs: get().tabs.filter((tab) => tab.id !== id) }),
  openGitGraph: (root) => {
    useUi.getState().setActivityView('history')
    window.dispatchEvent(new CustomEvent('git:open-history', { detail: { root } }))
  },
  openExternalFile: async (path) => api.openConfig(path),
  bump: (root) =>
    set({ diffEpoch: { ...get().diffEpoch, [root]: (get().diffEpoch[root] ?? 0) + 1 } }),
}))
