import { expect, it } from 'vitest'
import { rebaseGroups, squashRebaseSelection } from './rebaseSelection'
import type { GitRebaseEntry } from './ipc'
const entries = (): GitRebaseEntry[] =>
  Array.from({ length: 5 }, (_, index) => ({
    sha: String(index).repeat(40),
    parents: [String(index - 1).repeat(40)],
    subject: `Commit ${index}`,
    time: index,
    action: 'pick',
    segment: 0,
    message: null,
  }))
it('squashes a contiguous multi-selection into its previous commit without changing order', () => {
  const source = entries(),
    result = squashRebaseSelection(source, new Set([2, 3]))!
  expect(result.entries.map((entry) => entry.action)).toEqual([
    'pick',
    'pick',
    'squash',
    'squash',
    'pick',
  ])
  expect(result.entries.map((entry) => entry.sha)).toEqual(source.map((entry) => entry.sha))
  expect(rebaseGroups(result.entries)).toEqual([
    { first: 0, last: 0 },
    { first: 1, last: 3 },
    { first: 4, last: 4 },
  ])
  expect(source.every((entry) => entry.action === 'pick')).toBe(true)
})
it('retains the first entry as the base for a full selection and refuses invalid boundaries', () => {
  const source = entries()
  expect(squashRebaseSelection(source, new Set([0, 1, 2]))?.entries[0].action).toBe('pick')
  expect(squashRebaseSelection(source, new Set([0]))).toBeNull()
  expect(squashRebaseSelection(source, new Set([1, 3]))).toBeNull()
  source[2].segment = 1
  expect(squashRebaseSelection(source, new Set([2, 3]))).toBeNull()
  source[2].segment = 0
  source[1].parents.push('merge')
  expect(squashRebaseSelection(source, new Set([2, 3]))).toBeNull()
  source[1].parents.pop()
  source[1].action = 'drop'
  expect(squashRebaseSelection(source, new Set([2]))).toBeNull()
})
it('extends an existing squash group using its original base', () => {
  const source = entries()
  source[2].action = 'squash'
  expect(squashRebaseSelection(source, new Set([3]))?.first).toBe(1)
})

it('squashes every eligible selected commit into the first entry, preserving its edit intent and IDs', () => {
  const source = entries()
  source[0].action = 'edit'
  source[0].message = 'Keep the first commit message'
  const result = squashRebaseSelection(source, new Set(source.map((_, index) => index)))!
  expect(result.first).toBe(0)
  expect(result.last).toBe(source.length - 1)
  expect(result.entries[0]).toEqual(source[0])
  expect(result.entries.slice(1).every((entry) => entry.action === 'squash')).toBe(true)
  expect(result.entries.map((entry) => entry.sha)).toEqual(source.map((entry) => entry.sha))
  expect(rebaseGroups(result.entries)).toEqual([{ first: 0, last: source.length - 1 }])
})
