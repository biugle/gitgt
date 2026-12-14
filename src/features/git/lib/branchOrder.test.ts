import { expect, it } from 'vitest'
import { orderBranchesForDisplay } from './branchOrder'

const ref = (name: string, kind: 'local' | 'remote' = 'local') => ({ name, kind })

it('orders the current branch, other-worktree local branches, remaining locals, then remotes stably', () => {
  const refs = [
    ref('z-normal'),
    ref('origin/main', 'remote'),
    ref('a-worktree'),
    ref('a-normal'),
    ref('main'),
    ref('backup/topic', 'remote'),
    ref('b-worktree'),
  ]

  expect(
    orderBranchesForDisplay(refs, 'main', new Set(['main', 'a-worktree', 'b-worktree'])),
  ).toEqual([refs[4], refs[2], refs[6], refs[0], refs[3], refs[1], refs[5]])
})

it('keeps the current branch first when worktree inventory is unavailable', () => {
  const refs = [ref('topic'), ref('main'), ref('other')]
  expect(orderBranchesForDisplay(refs, 'main')).toEqual([refs[1], refs[0], refs[2]])
})
