import { describe, expect, it } from 'vitest'
import {
  emptyWorkspace,
  moveRepository,
  normalizeWorkspace,
  reorderRepository,
  rememberRepository,
  removeGroup,
} from './workspace'
describe('repository workspace persistence', () => {
  it('repairs duplicate imported IDs and unifies the recent entry with its open tab', () => {
    const s = normalizeWorkspace({
      tabs: [
        { id: 'same', root: '/a' },
        { id: 'same', root: '/b' },
      ],
      recent: [{ id: 'other', root: '/b' }],
    })
    expect(s.tabs[0].id).not.toBe(s.tabs[1].id)
    expect(s.recent[0].id).toBe(s.tabs[1].id)
  })
  it('repairs orphan groups and deduplicates paths without trusting imported fields', () => {
    const state = normalizeWorkspace({
      groups: [{ id: 'one', name: 'Work' }],
      tabs: [
        { id: 'x', root: '/a', groupId: 'gone' },
        { id: 'y', root: '/a' },
        { root: 'bad\0path' },
      ],
    })
    expect(state.tabs).toHaveLength(1)
    expect(state.tabs[0].groupId).toBe('default')
  })
  it('moves tabs across groups in the requested order and keeps recent membership', () => {
    let s = emptyWorkspace()
    s.groups.push({ id: 'work', name: 'Work' })
    s = rememberRepository(
      s,
      { id: 'a', root: '/a', name: 'A', groupId: 'default', isWorktree: false },
      1,
    )
    s = rememberRepository(
      s,
      { id: 'b', root: '/b', name: 'B', groupId: 'work', isWorktree: true },
      2,
    )
    s = moveRepository(s, 'a', 'work', 'b')
    expect(s.tabs.map((t) => t.id)).toEqual(['a', 'b'])
    expect(s.recent.find((t) => t.id === 'a')?.groupId).toBe('work')
    s = removeGroup(s, 'work')
    expect(s.tabs.every((t) => t.groupId === 'default')).toBe(true)
  })
  it('reorders a tab within its group without changing group membership or recents', () => {
    let s = emptyWorkspace()
    s.groups.push({ id: 'work', name: 'Work' })
    s = rememberRepository(
      s,
      { id: 'a', root: '/a', name: 'A', groupId: 'default', isWorktree: false },
      1,
    )
    s = rememberRepository(
      s,
      { id: 'b', root: '/b', name: 'B', groupId: 'default', isWorktree: false },
      2,
    )
    s = rememberRepository(
      s,
      { id: 'c', root: '/c', name: 'C', groupId: 'work', isWorktree: false },
      3,
    )

    const next = reorderRepository(s, 'b', 'a')
    expect(next.tabs.map((tab) => tab.id)).toEqual(['b', 'a', 'c'])
    expect(next.tabs.map((tab) => tab.groupId)).toEqual(['default', 'default', 'work'])
    expect(next.recent.map((tab) => [tab.id, tab.groupId])).toEqual([
      ['c', 'work'],
      ['b', 'default'],
      ['a', 'default'],
    ])
  })
  it('does not erase recents when a tab closes, and opening again replaces its timestamp', () => {
    const r = { id: 'a', root: '/a', name: 'A', groupId: 'default', isWorktree: false }
    let s = rememberRepository(emptyWorkspace(), r, 1)
    s.tabs = []
    s = rememberRepository(s, r, 2)
    expect(s.tabs).toHaveLength(1)
    expect(s.recent).toHaveLength(1)
    expect(s.recent[0].openedAt).toBe(2)
  })
})
