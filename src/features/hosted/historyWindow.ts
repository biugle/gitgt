import { budget } from '../git/lib/memoryBudget'
import { hosted } from './api'
import type { Commit, Ref } from './model'
import { fullSha, type Branch, type Options } from './shared'

// The providers page from one revision. For all branches, follow missing
// parents by SHA, once, rather than replaying every branch's shared history.
const pageSize = 50 // PAGE_SIZE in hosted/provider.rs

export type TagWindow = { names: Map<string, string>; next: number; limited: boolean }

// Match the provider's paging contract. Only an explicit request advances
// the cursor, never scrolling the commit list or changing branch filters.
export async function readTags(
  { account, repo }: Options,
  signal: AbortSignal,
  previous?: TagWindow,
): Promise<TagWindow> {
  const names = new Map(previous?.names)
  const limit = budget.gitGraphRefs()
  let next = previous?.next || 1
  for (let i = 0; i < 2 && next; i++) {
    if (signal.aborted) throw 'cancelled'
    const result = await hosted('tags', { account, repo, page: next }, signal)
    for (const { name, sha } of result.items) if (fullSha(sha)) names.set(name, sha)
    if (result.more && next * pageSize >= limit) return { names, next: 0, limited: true }
    next = result.more ? next + 1 : 0
  }
  return { names, next, limited: false }
}

type Walk = {
  refs: Ref[]
  nextRefs: number
  pending: Set<string>
  seen: Map<string, number>
  starts: string[]
}
export type HistoryWindow = {
  head: string
  pages: Commit[][]
  first: number
  offset: number
  more: boolean
  walk?: Walk
  limited?: boolean
}

// Reuse the exact SHA and the recorded ancestry page. In an all-branches
// graph the default branch may have been discovered after the first page.
export function headCursor(state: HistoryWindow): HistoryWindow {
  const first = state.walk?.seen.get(state.head) ?? 0
  let offset = 0
  if (first && state.walk) {
    for (const index of state.walk.seen.values()) if (index < first) offset++
  }
  return { ...state, first, offset, pages: [], more: true }
}

export async function readHistory(
  { account, repo }: Options,
  branch: Branch,
  main: string,
  signal: AbortSignal,
  previous?: HistoryWindow,
  back = false,
): Promise<HistoryWindow> {
  const read = (ref: string, page = 1) => hosted('history', { account, repo, ref, page }, signal)
  const state: HistoryWindow = previous
    ? { ...previous, pages: [...previous.pages] }
    : { head: '', pages: [], first: 0, offset: 0, more: false }
  const capacity = Math.floor((budget.gitGraphPages() * budget.gitGraphPage()) / pageSize)
  const append = (items: Commit[]) => {
    if (!items.length) return
    state.pages.push(items)
    while (state.pages.length > capacity) {
      state.first++
      state.offset += state.pages.shift()!.length
    }
  }
  const index = back ? state.first - 1 : state.first + state.pages.length
  const walk = state.walk
  if (!branch.all || walk?.starts[index]) {
    const ref = walk?.starts[index] || state.head || (branch.tag ? branch.sha : branch.name)
    const page = await read(ref, walk ? 1 : index + 1)
    const items = walk ? page.items.filter((c) => walk.seen.get(c.sha) === index) : page.items
    if (back) {
      if (!items.length) throw 'stale'
      state.first--
      state.offset -= items.length
      state.pages.unshift(items)
      while (state.pages.length > capacity) {
        state.pages.pop()
        state.more = true
      }
    } else {
      if (!walk) {
        state.head ||= items[0]?.sha ?? ''
        state.more = page.more && items.length > 0
      } else if (!items.length) throw 'stale'
      append(items)
      if (walk && index + 1 === walk.starts.length)
        state.more = !state.limited && !!(walk.nextRefs || walk.pending.size)
    }
    return state
  }

  // Build a new cursor transactionally. A cancelled/failed batch must not
  // consume tips or parent links from the last successful graph.
  const limit = budget.gitGraphRefs()
  const cursor: Walk = {
    refs: [...(walk?.refs ?? [])],
    nextRefs: walk?.nextRefs ?? 1,
    pending: new Set(walk?.pending),
    seen: new Map(walk?.seen),
    starts: [...(walk?.starts ?? [])],
  }
  state.walk = cursor
  const { pending, seen, starts, refs } = cursor
  let tips = refs.filter((r) => !seen.has(r.sha))
  if (!tips.length && cursor.nextRefs) {
    const page = await hosted('branches', { account, repo, page: cursor.nextRefs }, signal)
    tips = page.items.filter((r) => fullSha(r.sha))
    refs.push(...tips)
    cursor.nextRefs = page.more ? cursor.nextRefs + 1 : 0
    state.head ||= tips.find((r) => r.name === main)?.sha ?? ''
  }
  for (const { sha } of tips) if (!seen.has(sha)) pending.add(sha)
  // One branch page and up to three distinct tips per user request. Once
  // caught up with tips, a scroll fetches only one more slice of ancestry.
  const targets = tips.length
    ? new Set([state.head, ...tips.map((r) => r.sha)])
    : new Set([...pending].slice(0, 1))
  let count = 0
  for (const ref of targets) {
    if (!pending.has(ref)) continue
    if (count++ === 3 || seen.size + pageSize > limit) break
    const page = await read(ref)
    const items = page.items.filter((item) => {
      if (seen.has(item.sha)) return false
      pending.delete(item.sha)
      seen.set(item.sha, starts.length)
      return true
    })
    if (!seen.has(ref)) throw 'stale'
    for (const item of items) {
      for (const parent of item.parents) {
        if (fullSha(parent) && !seen.has(parent)) pending.add(parent)
      }
    }
    starts.push(ref)
    append(items)
    if (pending.size > limit) break
  }
  state.more = !!(cursor.nextRefs || pending.size)
  if (
    state.more &&
    (pending.size > limit ||
      seen.size + pageSize > limit ||
      (cursor.nextRefs && cursor.nextRefs * pageSize > limit))
  ) {
    state.limited = true
    state.more = false
  }
  return state
}

// Merge the branch pages like Git --date-order. Committer time orders the
// available tips, but a parent must follow every child. Replayed commits can
// share author dates. Keep discovery order for ties in committer time too.
export function historyRows(state: HistoryWindow): Commit[] {
  const commits = new Map(state.pages.flat().map((item) => [item.sha, item]))
  if (!state.walk) return [...commits.values()]
  const children = new Map<string, number>()
  for (const item of commits.values()) {
    for (const parent of item.parents) children.set(parent, (children.get(parent) ?? 0) + 1)
  }
  const result: Commit[] = []
  const ready: { item: Commit; time: number }[] = []
  const enqueue = (item: Commit) => {
    const time = Date.parse(item.date) || 0
    let left = 0
    let right = ready.length
    while (left < right) {
      const mid = (left + right) >>> 1
      if (ready[mid].time < time) left = mid + 1
      else right = mid
    }
    ready.splice(left, 0, { item, time })
  }
  for (const item of commits.values()) if (!children.has(item.sha)) enqueue(item)
  while (ready.length) {
    const { item } = ready.pop()!
    result.push(item)
    for (const parent of item.parents) {
      const left = children.get(parent)! - 1
      children.set(parent, left)
      const next = commits.get(parent)
      if (!left && next) enqueue(next)
    }
  }
  return result
}
