import { expect, it } from 'vitest'
import type { GitBranch } from './ipc'
import { branchSidebarRows } from './branchTree'

const branch = (name: string): GitBranch => ({
  name,
  kind: 'local',
  current: false,
  upstream: '',
  ahead: 0,
  behind: 0,
  sha: 'a'.repeat(40),
  time: 0,
  subject: '',
})

it('keeps the default flat view unchanged', () => {
  const branches = [branch('feature/ui'), branch('main')]
  expect(branchSidebarRows(branches, false)).toEqual([
    { kind: 'branch', branch: branches[0], label: 'feature/ui', depth: 0 },
    { kind: 'branch', branch: branches[1], label: 'main', depth: 0 },
  ])
})

it('groups slash-separated branch names and preserves expandable nested paths', () => {
  const branches = [branch('feature/ui'), branch('feature/api/v2'), branch('main')]
  expect(branchSidebarRows(branches, true)).toEqual([
    { kind: 'group', label: 'feature', path: 'feature', depth: 0 },
    { kind: 'branch', branch: branches[0], label: 'ui', depth: 1 },
    { kind: 'group', label: 'api', path: 'feature/api', depth: 1 },
    { kind: 'branch', branch: branches[1], label: 'v2', depth: 2 },
    { kind: 'branch', branch: branches[2], label: 'main', depth: 0 },
  ])
  expect(branchSidebarRows(branches, true, new Set(['feature']))).toEqual([
    { kind: 'group', label: 'feature', path: 'feature', depth: 0 },
    { kind: 'branch', branch: branches[2], label: 'main', depth: 0 },
  ])
})

it('keeps full refs intact while grouped sidebar labels omit every parent prefix', () => {
  const refs = Array.from({ length: 24 }, (_, index) => {
    const name = `team-${index % 4}/area-${index % 3}/branch-${index}`
    return { branch: branch(name), label: name.split('/').at(-1) }
  })
  const rows = branchSidebarRows(
    refs.map(({ branch }) => branch),
    true,
  )
  const rendered = rows.filter((row) => row.kind === 'branch')
  for (const { branch: expectedBranch, label } of refs) {
    const row = rendered.find(
      (candidate) => candidate.kind === 'branch' && candidate.branch.name === expectedBranch.name,
    )
    expect(row).toMatchObject({ kind: 'branch', branch: expectedBranch, label })
  }
  expect(rendered.every((row) => row.kind === 'branch' && !row.label.includes('/'))).toBe(true)
})
