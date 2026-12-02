import { expect, it } from 'vitest'
import { conflictContext, conflictDiff } from './conflictDiff'

it('keeps normal additions, deletions and unchanged context before and after a conflict', () => {
  const diff = conflictDiff(
    '@@ -1,3 +1,3 @@\n-old\n+new\n context\n@@ -20,2 +24,1 @@\n-deleted\n tail\n',
  )
  expect(conflictContext('new\ncontext\n', 1, diff)).toEqual([
    { kind: 'removed', text: 'old\n' },
    { kind: 'added', text: 'new\n' },
    { kind: 'context', text: 'context\n' },
  ])
  expect(conflictContext('tail\n', 24, diff, true)).toEqual([
    { kind: 'removed', text: 'deleted\n' },
    { kind: 'context', text: 'tail\n' },
  ])
})
it('preserves a deletion at EOF and groups unchanged text without one node per line', () => {
  const diff = conflictDiff('@@ -1,2 +1,1 @@\n same\n-deleted\n')
  expect(conflictContext('same\n', 1, diff, true)).toEqual([
    { kind: 'context', text: 'same\n' },
    { kind: 'removed', text: 'deleted\n' },
  ])
  expect(conflictContext('a\r\nb\r\nc', 1, conflictDiff(''))).toEqual([
    { kind: 'context', text: 'a\r\nb\r\nc' },
  ])
})
