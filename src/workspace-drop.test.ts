import { expect, it } from 'vitest'
import type { Repository } from './lib/workspace'
import { droppedTab } from './workspace-drop'

const repo = (id: string, groupId: string): Repository => ({
  id,
  root: `/${id}`,
  name: id,
  groupId,
  isWorktree: false,
})
const bounds = { left: 0, width: 100 }

it('reorders only within the same group and ignores cross-group tab targets', () => {
  const tabs = [repo('a', 'one'), repo('b', 'one'), repo('c', 'two')]
  expect(droppedTab(tabs, 'b', 'a', 25, bounds)).toEqual({ beforeId: 'a' })
  expect(droppedTab(tabs, 'b', 'c', 25, bounds)).toBeNull()
  expect(droppedTab(tabs, 'b', 'c', 75, bounds)).toBeNull()
})
