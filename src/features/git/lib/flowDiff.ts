import type { PatchRow } from './gitLineSelection'

type FlowSide = 'old' | 'new'
type Change = 'add' | 'delete' | 'edit'
type Ribbon = { start: number; end: number; change: Change }
type Guide = { start: number; change: 'add' | 'delete'; top: number }
type Column = {
  // Visible source rows still address the original patch for copying and writes.
  indices: number[]
  offsets: number[]
  scroll: number[]
}

export function flowChange(row: PatchRow) {
  if (!row.changed) return
  if (row.oldText === null) return 'add'
  if (row.newText === null) return 'delete'
  return 'edit'
}

/** Keep paired text intact. Only decorate the changed middle, preserving surrogate pairs. */
export function editedRange(row: PatchRow, side: FlowSide): [number, number] | undefined {
  const { oldText: before, newText: after } = row
  if (!row.changed || before === null || after === null || before.length + after.length > 8192)
    return
  const limit = Math.min(before.length, after.length)
  let start = 0,
    tail = 0
  while (start < limit && before[start] === after[start]) start++
  while (
    tail < limit - start &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++
  const text = side === 'old' ? before : after
  let end = text.length - tail
  if (start === end) return
  if (start > 0 && /[\uDC00-\uDFFF]/.test(text[start])) start--
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end++
  return [start, end]
}

export function lowerBound(offsets: readonly number[], y: number) {
  let lo = 0,
    hi = offsets.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (offsets[mid] < y) lo = mid + 1
    else hi = mid
  }
  return lo
}

function column(
  rows: readonly PatchRow[],
  side: FlowSide,
  height: number,
  rowHeight: number,
  hunkHeight: number,
): Column {
  const indices: number[] = [],
    offsets = [0]
  let total = 0
  for (const [index, row] of rows.entries()) {
    if (row.header || (side === 'old' ? row.oldText : row.newText) !== null) {
      indices.push(index)
      total += row.header ? hunkHeight : rowHeight
    }
    offsets.push(total)
  }
  // Follow the middle of each change, pinning a short column at either edge.
  const scroll = offsets.map((y) => Math.max(0, Math.min(y - height / 2, total - height)))
  return { indices, offsets, scroll }
}

/** One native scroll track. A one-sided edit advances only the column containing it. */
export function flowGeometry(
  rows: readonly PatchRow[],
  height: number,
  rowHeight: number,
  hunkHeight: number,
) {
  const old = column(rows, 'old', height, rowHeight, hunkHeight)
  const next = column(rows, 'new', height, rowHeight, hunkHeight)
  const track = [0],
    ribbons: Ribbon[] = []
  for (const [index, row] of rows.entries()) {
    const distance = Math.max(
      old.scroll[index + 1] - old.scroll[index],
      next.scroll[index + 1] - next.scroll[index],
    )
    track.push(track[index] + distance)
    const change = flowChange(row)
    if (!change) continue
    const previous = ribbons.at(-1)
    if (previous?.end === index && previous.change === change) previous.end++
    else ribbons.push({ start: index, end: index + 1, change })
  }
  return { old, new: next, track, ribbons }
}

export function flowFrame(geometry: ReturnType<typeof flowGeometry>, top: number, height: number) {
  const { track, ribbons } = geometry
  const y = Math.max(0, Math.min(top, track[track.length - 1]))
  const cursor = lowerBound(track, y)
  function pane({ offsets, indices, scroll }: Column) {
    const delta = cursor ? (track[cursor] - y) / (track[cursor] - track[cursor - 1]) : 0
    const top = Math.round(
      scroll[cursor] - (cursor ? (scroll[cursor] - scroll[cursor - 1]) * delta : 0),
    )
    const start = Math.max(0, lowerBound(offsets, top) - 1)
    const end = lowerBound(offsets, top + height)
    const from = Math.max(0, lowerBound(indices, start) - 6)
    const to = lowerBound(indices, end) + 6
    const guides: Guide[] = []
    return { top, offsets, indices: indices.slice(from, to), guides }
  }
  const old = pane(geometry.old),
    next = pane(geometry.new)
  const visible = []
  for (const { start, end, change } of ribbons) {
    const a = old.offsets[start] - old.top,
      b = next.offsets[start] - next.top
    if (a >= height && b >= height) break
    const c = old.offsets[end] - old.top,
      d = next.offsets[end] - next.top
    if (c <= 0 && d <= 0) continue
    // The empty side of a one-sided ribbon ends exactly between two rows. Use the
    // same scrolled coordinate as its tip. A ribbon can intersect the viewport
    // even when its tip is offscreen, in which case there is no guide.
    if (change !== 'edit' && height > 0) {
      const tip = change === 'add' ? a : b
      if (tip >= 0 && tip <= height) {
        const pane = change === 'add' ? old : next
        pane.guides.push({ start, change, top: Math.min(tip, height - 1) })
      }
    }
    // Horizontal tangents at the two code gutters, including zero-width insertion points.
    visible.push({
      start,
      change,
      path: `M0 ${a} C50 ${a} 50 ${b} 100 ${b} V${d} C50 ${d} 50 ${c} 0 ${c} Z`,
    })
  }
  return { old, new: next, ribbons: visible }
}
