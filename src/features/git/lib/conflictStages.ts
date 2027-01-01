import type { GitConflictStages } from './ipc'

export const stages = ['base', 'ours', 'theirs'] as const
type Stage = (typeof stages)[number]
type Cell = { number: number; value: string }
type Row = Record<Stage, Cell | undefined>
type Anchor = { i: number; j: number; previous?: Anchor }

// Preserve exact common lines as anchors. Limit repeated-line candidates so
// generated files don't trigger a quadratic alignment or a large LCS matrix.
function anchors(base: Cell[], side: Cell[]) {
  const positions = new Map<string, number[]>()
  for (let j = 0; j < side.length; j++) {
    const value = side[j].value
    const previous = positions.get(value)
    if (!previous) positions.set(value, [j])
    else if (previous.length <= 8) previous.push(j)
  }
  const tails: Anchor[] = []
  for (let i = 0; i < base.length; i++) {
    const js = positions.get(base[i].value)
    if (!js || js.length > 8) continue
    for (let k = js.length - 1; k >= 0; k--) {
      const j = js[k]
      let lo = 0,
        hi = tails.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (tails[mid].j < j) lo = mid + 1
        else hi = mid
      }
      if (tails[lo]?.j !== j) tails[lo] = { i, j, previous: tails[lo - 1] }
    }
  }
  const matches: Anchor[] = []
  let anchor: Anchor | undefined = tails.at(-1)
  while (anchor) {
    matches.push(anchor)
    anchor = anchor.previous
  }
  return matches.reverse()
}

function align(base: Cell[], side: Cell[]) {
  const matched = new Map<number, Cell>()
  const inserted = new Map<number, Cell[]>()
  let i = 0,
    j = 0
  for (const end of [...anchors(base, side), { i: base.length, j: side.length }]) {
    // Match repeated leading and trailing context skipped by the bounded search.
    while (i < end.i && j < end.j && base[i].value === side[j].value) matched.set(i++, side[j++])
    let a = end.i,
      b = end.j
    while (i < a && j < b && base[a - 1].value === side[b - 1].value) matched.set(--a, side[--b])
    while (i < a && j < b) matched.set(i++, side[j++])
    if (j < b) inserted.set(i, side.slice(j, b))
    if (end.i < base.length) matched.set(end.i, side[end.j])
    i = end.i + 1
    j = end.j + 1
  }
  return { matched, inserted }
}

function lines(value: string | null) {
  return (value?.match(/[^\n]*\n|[^\n]+$/g) ?? []).map((value, i) => ({ number: i + 1, value }))
}

// Alignment is exclusively for presentation. Conflict writes continue to use
// the worktree block ID and fingerprint, never inferred index line numbers.
export function compareStages(data: GitConflictStages) {
  const base = lines(data.base)
  const ours = align(base, lines(data.ours))
  const theirs = align(base, lines(data.theirs))
  const rows: Row[] = []
  const differences: number[] = []
  let previous = false
  const push = (row: Row) => {
    const changed = row.base?.value !== row.ours?.value || row.base?.value !== row.theirs?.value
    if (changed && !previous) differences.push(rows.length)
    previous = changed
    rows.push(row)
  }
  for (let i = 0; i <= base.length; i++) {
    const left = ours.inserted.get(i) ?? [],
      right = theirs.inserted.get(i) ?? []
    for (let j = 0; j < Math.max(left.length, right.length); j++)
      push({ base: undefined, ours: left[j], theirs: right[j] })
    if (i < base.length)
      push({ base: base[i], ours: ours.matched.get(i), theirs: theirs.matched.get(i) })
  }
  return { rows, differences }
}
