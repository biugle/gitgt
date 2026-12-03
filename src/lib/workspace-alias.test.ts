import { expect, it } from 'vitest'
import { normalizeWorkspace } from './workspace'
import { resolveWorkspaceAlias } from './workspace-alias'

it('resolves only the confirmed alias while preserving group, pinning and linked worktree metadata', () => {
  const state = normalizeWorkspace({
    groups: [{ id: 'team', name: 'Team' }],
    tabs: [
      { root: '/alias/repo', name: 'Custom', groupId: 'team', pinned: true },
      { root: '/linked', parentRoot: '/alias/repo', isWorktree: true },
    ],
    recent: [
      { root: '/alias/repo', openedAt: 2 },
      { root: '/real/repo', openedAt: 1 },
    ],
  })
  const resolved = resolveWorkspaceAlias(state, '/alias/repo', '/real/repo')
  expect(resolved.tabs[0]).toMatchObject({
    root: '/real/repo',
    name: 'Custom',
    groupId: 'team',
    pinned: true,
  })
  expect(resolved.tabs[1]).toMatchObject({ root: '/linked', parentRoot: '/real/repo' })
  expect(resolved.recent).toHaveLength(1)
  expect(state.tabs[0].root).toBe('/alias/repo')
  const duplicated = {
    ...state,
    tabs: [...state.tabs, { ...state.tabs[0], id: '/real/repo', root: '/real/repo' }],
  }
  expect(resolveWorkspaceAlias(duplicated, '/alias/repo', '/real/repo').tabs).toHaveLength(2)
})
