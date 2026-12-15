import { expect, it } from 'vitest'
import {
  trimGitGraphPages,
  gitGraphNavigation,
  gitGraphJumpTargets,
  jumpToGitCommit,
  forgetGitGraph,
  prioritizeGitRefs,
  resizeGitGraphColumn,
  gitGraphPaneSize,
  retainGitGraph,
  takeGitGraph,
  clearGitGraphHandoffs,
  revealGitJumpRef,
  gitGraphJumpRefs,
  gitJumpFallbacks,
} from './gitGraphState'
import { budget } from './memoryBudget'
import type { GitGraphPage } from './ipc'
const page = (offset: number, count: number, name = 'ref'): GitGraphPage => ({
  offset,
  commits: [],
  refs: Array.from({ length: count }, (_, index) => ({
    name: `${name}-${index}`,
    sha: 'a'.repeat(40),
    kind: 'tag',
  })),
  branch: 'main',
  branches: [],
  head: '',
  snapshot: '',
  hasMore: true,
  total: null,
})
it('keeps unrelated visibility unchanged while proving the smallest jump fallback', () => {
  const current = {
    scope: 'current' as const,
    branch: '',
    remoteSource: 'origin',
    remoteMode: 'none' as const,
    tagMode: 'none' as const,
    search: '',
  }
  const local = gitJumpFallbacks(current, { name: 'feature', kind: 'local' })
  expect(local).toEqual([{ ...current, scope: 'all' }])
  const remote = gitJumpFallbacks(current, { name: 'upstream/feature', kind: 'remote' })
  expect(remote.every((view) => view.tagMode === 'none')).toBe(true)
  expect(remote.at(-1)?.remoteMode).toBe('all')
  const tag = gitJumpFallbacks(current, { name: 'upstream/v1', kind: 'remote-tag' })
  expect(tag.every((view) => view.remoteMode === 'none')).toBe(true)
})
it('clears search without escaping an explicitly selected history scope', () => {
  const current = {
    scope: 'branch' as const,
    branch: 'feature',
    remoteSource: 'origin',
    remoteMode: 'none' as const,
    tagMode: 'none' as const,
    search: 'needle',
  }
  expect(gitJumpFallbacks(current, { name: 'feature', kind: 'local' }, true)).toEqual([
    { ...current, search: '' },
  ])
  expect(gitJumpFallbacks({ ...current, search: '' }, undefined, true)).toEqual([])
})
it('reveals the requested reference independently of commit residency and retains compatible filters', () => {
  const view = {
    scope: 'current' as const,
    branch: '',
    currentBranch: 'main',
    remoteMode: 'none' as const,
    tagMode: 'none' as const,
  }
  expect(revealGitJumpRef(view, { name: 'v1', kind: 'tag' }, false)).toEqual({ tagMode: 'local' })
  expect(revealGitJumpRef(view, { name: 'main', kind: 'local' }, false)).toEqual({})
  expect(
    revealGitJumpRef({ ...view, currentBranch: 'feature' }, { name: 'main', kind: 'local' }, false),
  ).toEqual({ scope: 'all', branch: '' })
  expect(
    revealGitJumpRef(
      { ...view, scope: 'branch', branch: 'feature', currentBranch: 'feature' },
      { name: 'main', kind: 'local' },
      false,
    ),
  ).toEqual({ scope: 'all', branch: '' })
  expect(
    revealGitJumpRef(
      { ...view, scope: 'branch', branch: 'main', currentBranch: 'feature' },
      { name: 'main', kind: 'local' },
      false,
    ),
  ).toEqual({})
  expect(
    revealGitJumpRef(
      { ...view, scope: 'branch', branch: 'feature', currentBranch: 'feature' },
      { name: 'main', kind: 'local' },
      true,
    ),
  ).toEqual({})
  expect(revealGitJumpRef(view, { name: 'origin/topic', kind: 'remote' }, false)).toEqual({
    remoteMode: 'all',
  })
  expect(
    revealGitJumpRef(
      { ...view, remoteMode: 'all', tagMode: 'all' },
      { name: 'origin/topic', kind: 'remote' },
      true,
    ),
  ).toEqual({})
  jumpToGitCommit('/intent', 'a'.repeat(40), false, { name: 'v1', kind: 'tag' })
  expect(gitGraphJumpRefs.get('/intent')?.name).toBe('v1')
  forgetGitGraph('/intent')
  expect(gitGraphJumpRefs.has('/intent')).toBe(false)
})

it('bounds tab handoffs, consumes them once and never restores a different query or closed project', () => {
  clearGitGraphHandoffs()
  const snapshot = page(0, 3)
  retainGitGraph('a', 'all', snapshot)
  retainGitGraph('b', 'all', snapshot)
  retainGitGraph('c', 'all', snapshot)
  expect(takeGitGraph('a', 'all')).toBeUndefined()
  expect(takeGitGraph('b', 'local')).toBeUndefined()
  expect(takeGitGraph('c', 'all')).toBe(snapshot)
  expect(takeGitGraph('c', 'all')).toBeUndefined()
  retainGitGraph('closed', 'all', snapshot)
  forgetGitGraph('closed')
  expect(takeGitGraph('closed', 'all')).toBeUndefined()
  retainGitGraph('large', 'all', page(0, budget.gitGraphRefs()))
  expect(takeGitGraph('large', 'all')).toBeUndefined()
})
it('evicts old pages and shares one decoration budget across resident pages', () => {
  const latest = page(600, budget.gitGraphRefs())
  const kept = trimGitGraphPages([page(0, 2), page(200, 2), page(400, 2), latest])
  expect(kept.map((item) => item.offset)).toEqual([200, 400, 600])
  expect(kept.flatMap((item) => item.refs).length).toBeLessThanOrEqual(budget.gitGraphRefs())
  expect(kept[0].refs).toEqual([])
  expect(kept[2].refs.length).toBeGreaterThan(0)
})
it('bounds retained reference bytes even when individual names are large', () => {
  const kept = trimGitGraphPages([
    page(0, 200, 'x'.repeat(10000)),
    page(200, 200, 'x'.repeat(10000)),
  ])
  const size = kept
    .flatMap((item) => item.refs)
    .reduce((bytes, ref) => bytes + (ref.name.length + ref.sha.length) * 2 + 80, 0)
  expect(size).toBeLessThanOrEqual(budget.gitGraphOutputBytes())
})

it('prioritizes local branches over remotes and all branches over tags', () => {
  const refs = [
    { name: 'release', sha: 'a', kind: 'tag' as const },
    { name: 'origin/main', sha: 'a', kind: 'remote' as const },
    { name: 'main', sha: 'a', kind: 'local' as const },
  ]
  expect(prioritizeGitRefs(refs, true, true).map((ref) => ref.kind)).toEqual([
    'local',
    'remote',
    'tag',
  ])
  expect(prioritizeGitRefs(refs, false, false).map((ref) => ref.name)).toEqual(['main'])
  expect(refs[0].kind).toBe('tag')
  const older = page(0, 1)
  older.refs[0].kind = 'local'
  const latest = page(200, budget.gitGraphRefs())
  expect(trimGitGraphPages([older, latest])[0].refs).toEqual(older.refs)
})
it('resizes neighboring columns without changing the table width and clamps minimums', () => {
  const initial = [120, 300, 90, 180, 170]
  expect(resizeGitGraphColumn(initial, 1, 20)).toEqual([120, 320, 70, 180, 170])
  expect(resizeGitGraphColumn(initial, 1, 500)[2]).toBe(64)
  expect(resizeGitGraphColumn(initial, 1, -500)[1]).toBe(160)
  expect(resizeGitGraphColumn(initial, 4, 5000)).toBe(initial)
  expect(resizeGitGraphColumn(initial, 1, NaN)).toBe(initial)
})

it('keeps both file/detail regions visible and validates saved pane proportions', () => {
  expect(gitGraphPaneSize('filesHeight')).toBe(0.4)
  expect(gitGraphPaneSize('filesHeight', 2)).toBe(0.85)
  expect(gitGraphPaneSize('filesHeight', -1)).toBe(0.12)
  expect(gitGraphPaneSize('history', NaN)).toBe(0.56)
})

it('jumps to a commit without mutating any history filter and releases pending targets on close', () => {
  const previous = {
    scope: 'branch' as const,
    branch: 'topic',
    returnBranch: 'main',
    remote: false,
    ascending: true,
    search: 'release',
    selected: 'old',
    offset: 200,
  }
  gitGraphNavigation.set('/repo', previous)
  jumpToGitCommit('/repo', 'a'.repeat(40))
  expect(gitGraphNavigation.get('/repo')).toBe(previous)
  expect(gitGraphJumpTargets.get('/repo')).toBe('a'.repeat(40))
  forgetGitGraph('/repo')
  expect(gitGraphJumpTargets.has('/repo')).toBe(false)
})

it('keeps ordinary local branch badge ordering even when the current branch differs', () => {
  const refs = ['topic', 'master', 'feature'].map((name) => ({
    name,
    kind: 'local' as const,
    sha: 'a',
  }))
  expect(prioritizeGitRefs(refs, true, true).map((ref) => ref.name)).toEqual([
    'feature',
    'master',
    'topic',
  ])
  expect(refs.map((ref) => ref.name)).toEqual(['topic', 'master', 'feature'])
})

it('keeps remote HEAD ahead of remote branches and local tags ahead of source tags', () => {
  const refs = [
    { name: 'origin/v1', kind: 'remote-tag' as const, sha: 'a' },
    { name: 'v1', kind: 'tag' as const, sha: 'a' },
    { name: 'aaa/main', kind: 'remote' as const, sha: 'a' },
    { name: 'zzz/HEAD', kind: 'remote' as const, sha: 'a' },
    { name: 'main', kind: 'local' as const, sha: 'a' },
  ]
  expect(prioritizeGitRefs(refs, true, true).map((ref) => ref.name)).toEqual([
    'main',
    'zzz/HEAD',
    'aaa/main',
    'v1',
    'origin/v1',
  ])
  expect(prioritizeGitRefs(refs, false, true).map((ref) => ref.name)).toEqual(['main', 'v1'])
})
