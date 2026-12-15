import gitLimits from './gitUiLimits.json'
import { budget } from './memoryBudget'
import type { GitGraphPage, GitGraphQuery } from './ipc'
export type GitGraphNavigation = {
  scope: GitGraphQuery['scope']
  branch: string
  remoteSource?: string
  returnBranch: string
  remote: boolean
  ascending: boolean
  search: string
  selected: string
  offset: number
  anchor?: string
  scrollOffset?: number
  tags?: boolean
  remoteMode?: import('../../../shared/repository-views').RefVisibility
  tagMode?: import('../../../shared/repository-views').RefVisibility
  columns?: number[]
  history?: number
  detailsWidth?: number
  filesHeight?: number
  fileMode?: 'list' | 'tree'
}
/** No commits or hunks are persisted. Only navigation for projects still open in this window. */
export const gitGraphNavigation = new Map<string, GitGraphNavigation>()
export function forgetGitGraph(root: string, preserveHandoff = false) {
  if (!preserveHandoff) handoffs.delete(root)
  gitGraphNavigation.delete(root)
  gitGraphJumpTargets.delete(root)
  gitGraphFollowTargets.delete(root)
  gitGraphJumpRefs.delete(root)
}

type Handoff = { signature: string; page: GitGraphPage; time: number; bytes: number }
const handoffs = new Map<string, Handoff>()
/** A short presentation handoff, never a source of Git truth. Two tabs share a quarter-page budget. */
export function retainGitGraph(root: string, signature: string, page: GitGraphPage) {
  handoffs.delete(root)
  const bytes = JSON.stringify(page).length * 2
  const max = Math.floor(budget.gitGraphOutputBytes() / 4)
  if (bytes > max) return
  handoffs.set(root, { signature, page, time: Date.now(), bytes })
  let size = [...handoffs.values()].reduce((sum, item) => sum + item.bytes, 0)
  for (const [key, item] of handoffs) {
    if (handoffs.size <= 2 && size <= max) break
    handoffs.delete(key)
    size -= item.bytes
  }
}
export function takeGitGraph(root: string, signature: string): GitGraphPage | undefined {
  const value = handoffs.get(root)
  handoffs.delete(root)
  return value && value.signature === signature && Date.now() - value.time < 30_000
    ? value.page
    : undefined
}
export function clearGitGraphHandoffs() {
  handoffs.clear()
}

export const gitGraphJumpTargets = new Map<string, string>()
export const gitGraphFollowTargets = new Map<string, string>()
export type GitJumpRef = Pick<import('./ipc').GitGraphRef, 'name' | 'kind'>
export type GitJumpFilters = Pick<GitGraphNavigation, 'scope' | 'branch' | 'search'> & {
  remoteSource: string
  remoteMode: import('../../../shared/repository-views').RefVisibility
  tagMode: import('../../../shared/repository-views').RefVisibility
}
/** Probe each smallest relaxation before committing it; branch jumps never enable tags. */
export function gitJumpFallbacks(
  current: GitJumpFilters,
  ref?: GitJumpRef,
  preserveScope = false,
): GitJumpFilters[] {
  const candidates: GitJumpFilters[] = []
  const seen = new Set([JSON.stringify(current)])
  const add = (value: GitJumpFilters) => {
    const key = JSON.stringify(value)
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push(value)
    }
  }
  const clearSearch = { ...current, search: '' }
  add(clearSearch)
  if (preserveScope) return candidates
  const all: GitJumpFilters = { ...clearSearch, scope: 'all', branch: '' }
  add(all)
  if (ref?.kind === 'local' || ref?.kind === 'tag') return candidates
  if (ref?.kind === 'remote-tag') {
    add({ ...all, remoteSource: '', tagMode: 'all' })
    return candidates
  }
  const remotes: GitJumpFilters = { ...all, remoteSource: '', remoteMode: 'all' }
  add(remotes)
  if (!ref) add({ ...remotes, tagMode: 'all' })
  return candidates
}
export const gitGraphJumpRefs = new Map<string, GitJumpRef>()
/** A visible commit does not prove that its requested reference is visible. */
export function revealGitJumpRef(
  view: Pick<GitGraphNavigation, 'scope' | 'branch' | 'remoteMode' | 'tagMode' | 'remoteSource'> & {
    currentBranch: string
  },
  ref: GitJumpRef,
  visible: boolean,
) {
  const patch: Partial<GitGraphNavigation> = {}
  const localBranchIsFiltered =
    ref.kind === 'local' &&
    !visible &&
    ((view.scope === 'branch' && view.branch !== ref.name) ||
      (view.scope === 'current' && view.currentBranch !== ref.name))
  if (localBranchIsFiltered) {
    patch.scope = 'all'
    patch.branch = ''
  }
  if (ref.kind === 'tag' && view.tagMode === 'none') patch.tagMode = 'local'
  if (ref.kind === 'remote-tag' && view.tagMode !== 'all') patch.tagMode = 'all'
  // An unloaded page or hidden badge does not prove that the scope excludes its commit.
  if (ref.kind === 'remote' && !visible) {
    if (view.remoteMode !== 'all') patch.remoteMode = 'all'
  }
  if (
    (ref.kind === 'remote' || ref.kind === 'remote-tag') &&
    view.remoteSource &&
    !ref.name.startsWith(`${view.remoteSource}/`)
  )
    patch.remoteSource = ''
  return patch
}
/** Preview only an already rendered ref; authoritative resolution still runs independently. */
export function previewGitBranch(root: string, name: string, kind: 'local' | 'remote') {
  window.dispatchEvent(new CustomEvent('git:graph-preview', { detail: { root, name, kind } }))
}
export function queueGitGraphJump(root: string, sha: string, follow = false, ref?: GitJumpRef) {
  if (ref) gitGraphJumpRefs.set(root, ref)
  else gitGraphJumpRefs.delete(root)
  if (follow) gitGraphFollowTargets.set(root, sha)
  else gitGraphFollowTargets.delete(root)
  gitGraphJumpTargets.set(root, sha)
}
export function jumpToGitCommit(
  root: string,
  sha: string,
  follow = false,
  ref?: GitJumpRef,
  options: { fresh?: boolean } = {},
) {
  queueGitGraphJump(root, sha, follow, ref)
  window.dispatchEvent(
    new CustomEvent('git:graph-jump', { detail: { root, sha, ref, fresh: options.fresh } }),
  )
}

/** Keep one reference budget across all resident pages, prioritizing branches, then recent pages. */
export function trimGitGraphPages<T extends GitGraphPage>(
  pages: T[],
  retain: 'start' | 'end' = 'end',
): T[] {
  const limit = budget.gitGraphPages()
  const kept = retain === 'start' ? pages.slice(0, limit) : pages.slice(-limit)
  let count = 0,
    bytes = 0
  const selected = new Set<import('./ipc').GitGraphRef>()
  for (const kind of ['local', 'remote', 'tag', 'remote-tag'] as const)
    for (let index = kept.length - 1; index >= 0; index--) {
      for (const ref of kept[index].refs) {
        if (ref.kind !== kind) continue
        const size = (ref.name.length + ref.sha.length) * 2 + 80
        if (count >= budget.gitGraphRefs() || bytes + size > budget.gitGraphOutputBytes()) continue
        count++
        bytes += size
        selected.add(ref)
      }
    }
  const result = kept.map((page) => ({
    ...page,
    refs: page.refs.filter((ref) => selected.has(ref)),
  }))
  return result as T[]
}

/** Stable priority also controls which badges survive width and count limits. */
export function prioritizeGitRefs(
  refs: import('./ipc').GitGraphRef[],
  remote: boolean,
  tags: boolean,
  remoteTags = remote && tags,
) {
  const rank = (ref: import('./ipc').GitGraphRef) =>
    ref.kind === 'local'
      ? 0
      : ref.kind === 'remote'
        ? ref.name.endsWith('/HEAD')
          ? 1
          : 2
        : ref.kind === 'tag'
          ? 3
          : 4
  const seen = new Set<string>()
  return refs
    .filter((ref) => {
      const key = `${ref.kind}\0${ref.name}\0${ref.sha}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .filter(
      (ref) =>
        (remote || ref.kind !== 'remote') &&
        (remoteTags || ref.kind !== 'remote-tag') &&
        (tags || (ref.kind !== 'tag' && ref.kind !== 'remote-tag')),
    )
    .sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name))
}
export function resizeGitGraphColumn(widths: number[], index: number, delta: number): number[] {
  const limits = gitLimits.graphColumns
  if (
    widths.length !== limits.minWidths.length ||
    !widths.every(Number.isFinite) ||
    !Number.isFinite(delta) ||
    index < 0 ||
    index >= widths.length - 1
  )
    return widths
  const result = widths.map((width, item) =>
    Math.min(limits.maxWidth, Math.max(limits.minWidths[item], width)),
  )
  const minimum = Math.max(
    limits.minWidths[index] - result[index],
    index + 1 < result.length ? result[index + 1] - limits.maxWidth : -Infinity,
  )
  const maximum = Math.min(
    limits.maxWidth - result[index],
    index + 1 < result.length ? result[index + 1] - limits.minWidths[index + 1] : Infinity,
  )
  const change = Math.min(maximum, Math.max(minimum, delta))
  result[index] += change
  if (index + 1 < result.length) result[index + 1] -= change
  return result
}
export const gitGraphColumnBounds = gitLimits.graphColumns

export function gitGraphPaneSize(pane: keyof typeof gitLimits.graphPanes, value?: number) {
  const range = gitLimits.graphPanes[pane]
  return value == null || !Number.isFinite(value)
    ? range.initial
    : Math.min(range.max, Math.max(range.min, value))
}

export const gitGraphPaneBounds = gitLimits.graphPanes
