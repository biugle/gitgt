import { expect, it } from 'vitest'
import {
  trimGitGraphPages,
  workingTreeFiles,
  precedingGraphPage,
  gitGraphNavigation,
  gitGraphJumpTargets,
  jumpToGitCommit,
  forgetGitGraph,
  prioritizeGitRefs,
  resizeGitGraphColumn,
  gitGraphColumnBounds,
  gitGraphPaneSize,
  retainGitGraph,
  takeGitGraph,
  clearGitGraphHandoffs,
  gitJumpReferenceAllowed,
  gitGraphJumpRefs,
  gitJumpFilterCandidates,
  updateGitGraphRemote,
} from './gitGraphState'
import { budget } from './memoryBudget'
import type { GitGraphPage } from './ipc'
it('walks back from unaligned final windows without gaps or duplicate commits', () => {
  for (const size of [100, 200])
    for (const total of [201, 450, 600, 30678]) {
      let first = Math.max(0, total - size)
      const seen = new Set(Array.from({ length: total - first }, (_, i) => first + i))
      while (first > 0) {
        const { offset, limit } = precedingGraphPage(first, size)
        expect(offset + limit).toBe(first)
        expect(limit).toBeGreaterThan(0)
        for (let i = offset; i < first; i++) seen.add(i)
        first = offset
      }
      expect(seen.size).toBe(total)
    }
})
it('keeps first-seen status and order across staged, unstaged, new and conflicted paths', () => {
  const staged = Array.from({ length: 5000 }, (_, i) => ({ path: String(i), status: 'A ' }))
  const changes = staged.map((f) => ({ ...f, status: ' M' }))
  const extra = { path: 'extra', status: '??' }
  expect(workingTreeFiles(staged, changes, [extra], [changes[0]])).toEqual([...staged, extra])
})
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
it('preserves unrelated navigation and drops stale handoffs when editing remotes outside history', () => {
  const root = '/inactive-graph-remote'
  const saved = {
    filtersLocked: true,
    scope: 'branch' as const,
    branch: 'topic',
    remoteSource: 'team',
    returnBranch: 'main',
    remote: true,
    ascending: false,
    search: 'bug',
    selected: 'a'.repeat(40),
    offset: 20,
  }
  gitGraphNavigation.set(root, saved)
  retainGitGraph(root, 'previous', page(0, 1))
  try {
    updateGitGraphRemote(root, 'team/mirror', 'mirror')
    expect(takeGitGraph(root, 'previous')).toBeUndefined()
    expect(gitGraphNavigation.get(root)).toEqual(saved)
    updateGitGraphRemote(root, 'team', 'team/new')
    expect(gitGraphNavigation.get(root)).toEqual({ ...saved, remoteSource: 'team/new' })
    updateGitGraphRemote(root, 'team/new', null)
    expect(gitGraphNavigation.get(root)).toEqual({ ...saved, remoteSource: '' })
  } finally {
    forgetGitGraph(root)
  }
})
it('matches the longest configured source for remote branch and tag jumps in either order', () => {
  const target = 'a'.repeat(40)
  const filters = {
    scope: 'all' as const,
    branch: '',
    remoteSource: 'team',
    remoteMode: 'all' as const,
    tagMode: 'all' as const,
    search: '',
  }
  for (const kind of ['remote', 'remote-tag'] as const) {
    for (const sources of [
      ['team', 'team/mirror'],
      ['team/mirror', 'team'],
    ]) {
      for (const name of ['team/release/v2', 'team/mirror/release/v2', 'team/mirror2/v2']) {
        const matches = name !== 'team/mirror/release/v2'
        const ref = { name, kind }
        expect(
          gitJumpReferenceAllowed({ ...filters, currentBranch: 'main' }, ref, target, [], sources),
        ).toBe(matches)
        expect(gitJumpFilterCandidates(filters, ref, false, sources)).toEqual(
          matches ? [] : [{ ...filters, remoteSource: '' }],
        )
      }
    }
  }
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
  const local = gitJumpFilterCandidates(current, { name: 'feature', kind: 'local' })
  expect(local).toEqual([{ ...current, scope: 'all' }])
  const remote = gitJumpFilterCandidates(current, { name: 'upstream/feature', kind: 'remote' })
  expect(remote.every((view) => view.tagMode === 'none')).toBe(true)
  expect(remote.at(-1)?.remoteMode).toBe('all')
  const tag = gitJumpFilterCandidates(current, { name: 'upstream/v1', kind: 'remote-tag' })
  expect(tag.every((view) => view.remoteMode === 'none')).toBe(true)
  expect(tag.some((view) => view.tagMode === 'all' && view.remoteSource === '')).toBe(true)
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
  expect(gitJumpFilterCandidates(current, { name: 'feature', kind: 'local' }, true)).toEqual([
    { ...current, search: '' },
  ])
  expect(gitJumpFilterCandidates({ ...current, search: '' }, undefined, true)).toEqual([])
})
it('checks whether a ref is excluded by the current history filters', () => {
  const targetSha = 'd'.repeat(40)
  const view = {
    scope: 'current' as const,
    branch: '',
    currentBranch: 'main',
    remoteMode: 'none' as const,
    tagMode: 'none' as const,
    remoteSource: 'origin',
    search: '',
  }
  expect(gitJumpReferenceAllowed(view, { name: 'v1', kind: 'tag' }, targetSha)).toBe(false)
  expect(
    gitJumpReferenceAllowed({ ...view, tagMode: 'local' }, { name: 'v1', kind: 'tag' }, targetSha),
  ).toBe(true)
  expect(gitJumpReferenceAllowed(view, { name: 'main', kind: 'local' }, targetSha)).toBe(true)
  expect(
    gitJumpReferenceAllowed(
      { ...view, currentBranch: 'feature' },
      { name: 'main', kind: 'local' },
      targetSha,
    ),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed(
      { ...view, scope: 'branch', branch: 'main', currentBranch: 'feature' },
      { name: 'main', kind: 'local' },
      targetSha,
    ),
  ).toBe(true)
  expect(gitJumpReferenceAllowed(view, { name: 'origin/topic', kind: 'remote' }, targetSha)).toBe(
    false,
  )
  expect(
    gitJumpReferenceAllowed(
      { ...view, remoteMode: 'all' },
      { name: 'origin/topic', kind: 'remote' },
      targetSha,
    ),
  ).toBe(true)
  expect(
    gitJumpReferenceAllowed(
      { ...view, remoteMode: 'all' },
      { name: 'upstream/topic', kind: 'remote' },
      targetSha,
    ),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed(
      { ...view, remoteMode: 'all', remoteSource: '' },
      { name: 'upstream/topic', kind: 'remote' },
      targetSha,
    ),
  ).toBe(true)
  expect(
    gitJumpReferenceAllowed(
      { ...view, scope: 'local' },
      { name: 'other-local-branch', kind: 'local' },
      targetSha,
    ),
  ).toBe(true)
  jumpToGitCommit('/intent', 'a'.repeat(40), false, { name: 'v1', kind: 'tag' })
  expect(gitGraphJumpRefs.get('/intent')?.name).toBe('v1')
  forgetGitGraph('/intent')
  expect(gitGraphJumpRefs.has('/intent')).toBe(false)
})

it('keeps only the exact related remote reference rendered at the target SHA', () => {
  const targetSha = 'a'.repeat(40)
  const ref = { name: 'origin/topic', kind: 'remote' as const }
  const rendered = { ...ref, sha: targetSha }
  const filters = {
    scope: 'all' as const,
    branch: '',
    currentBranch: 'main',
    remoteMode: 'local' as const,
    tagMode: 'none' as const,
    remoteSource: 'origin',
    search: '',
  }

  expect(gitJumpReferenceAllowed(filters, ref, targetSha, [rendered])).toBe(true)
  expect(
    gitJumpReferenceAllowed(filters, ref, targetSha, [{ ...rendered, sha: 'b'.repeat(40) }]),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed(filters, ref, targetSha, [{ ...rendered, name: 'origin/other' }]),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed(filters, ref, targetSha, [{ ...rendered, kind: 'remote-tag' }]),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed(filters, ref, targetSha, [{ ...rendered, name: 'upstream/topic' }]),
  ).toBe(false)
  expect(
    gitJumpReferenceAllowed({ ...filters, remoteSource: 'upstream' }, ref, targetSha, [rendered]),
  ).toBe(false)
  expect(gitJumpReferenceAllowed({ ...filters, remoteMode: 'all' }, ref, targetSha)).toBe(true)
})

it('keeps ref fallback candidates minimal and ordered before widening the graph scope', () => {
  const current = {
    scope: 'current' as const,
    branch: '',
    remoteSource: 'origin',
    remoteMode: 'none' as const,
    tagMode: 'none' as const,
    search: 'release',
  }
  const tagCandidates = gitJumpFilterCandidates(current, { name: 'v1', kind: 'tag' })
  expect(tagCandidates[0]).toEqual({ ...current, search: '' })
  expect(tagCandidates[1]).toEqual({ ...current, search: '', tagMode: 'local' })
  expect(tagCandidates[1]?.scope).toBe('current')
  expect(tagCandidates.at(-1)).toMatchObject({ scope: 'all', tagMode: 'local' })

  const remote = gitJumpFilterCandidates(current, { name: 'origin/topic', kind: 'remote' })
  expect(remote[1]).toEqual({ ...current, search: '', remoteMode: 'all' })
  expect(remote[1]?.tagMode).toBe('none')
  expect(remote.at(-1)).toMatchObject({ scope: 'all', remoteMode: 'all' })

  const otherRemote = gitJumpFilterCandidates(current, { name: 'upstream/topic', kind: 'remote' })
  expect(otherRemote[2]).toMatchObject({
    search: '',
    remoteMode: 'all',
    remoteSource: '',
    scope: 'current',
  })
  expect(otherRemote.at(-1)).toMatchObject({ scope: 'all', remoteSource: '' })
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
it('resizes Graph independently even when Description has no room to shrink', () => {
  const { minWidths, maxWidth } = gitGraphColumnBounds
  for (const description of [minWidths[1], 300, maxWidth]) {
    const rest = [description, 90, 180, 170]
    const initial = [120, ...rest]
    for (const [delta, width] of [
      [10, 130],
      [50, 170],
      [-14.5, 105.5],
      [-maxWidth, minWidths[0]],
      [maxWidth, maxWidth],
    ]) {
      expect(resizeGitGraphColumn(initial, 0, delta)).toEqual([width, ...rest])
    }
    expect(initial).toEqual([120, ...rest])
  }
})
it('resizes neighboring metadata columns without changing the table width and clamps minimums', () => {
  const initial = [120, 300, 90, 180, 170]
  expect(resizeGitGraphColumn(initial, 1, 20)).toEqual([120, 320, 70, 180, 170])
  expect(resizeGitGraphColumn(initial, 1, 500)[2]).toBe(64)
  expect(resizeGitGraphColumn(initial, 1, -500)[1]).toBe(160)
  expect(resizeGitGraphColumn(initial, 2, 20)).toEqual([120, 300, 110, 160, 170])
  expect(resizeGitGraphColumn(initial, 3, 20)).toEqual([120, 300, 90, 200, 150])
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
