export type GitLineSelection = { oldLine: number | null; newLine: number | null }
export type SelectionGesture = { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }

/** The same Ctrl/Command/Shift rules apply on every platform and in both diff layouts. */
export function selectDiffRows(
  current: ReadonlySet<number>,
  anchor: number | null,
  index: number,
  gesture: SelectionGesture,
  selectable: (index: number) => boolean,
): { selected: Set<number>; anchor: number } {
  if (gesture.shiftKey && anchor !== null) {
    const selected = gesture.ctrlKey || gesture.metaKey ? new Set(current) : new Set<number>()
    for (let row = Math.min(anchor, index); row <= Math.max(anchor, index); row++)
      if (selectable(row)) selected.add(row)
    return { selected, anchor }
  }
  const selected = gesture.ctrlKey || gesture.metaKey ? new Set(current) : new Set<number>()
  if (selectable(index)) {
    if (selected.has(index)) selected.delete(index)
    else selected.add(index)
  }
  return { selected, anchor: index }
}

/** Selection by stable row identity, with ranges in the displayed order. */
export function selectListedRows(
  rows: readonly string[],
  current: readonly string[],
  anchor: string,
  target: string,
  gesture: SelectionGesture,
) {
  const index = rows.indexOf(target)
  if (index < 0) return { paths: [], anchor: '' }
  const indices = new Set(current.map((key) => rows.indexOf(key)).filter((value) => value >= 0))
  const start = rows.indexOf(anchor)
  const result = selectDiffRows(
    indices,
    start < 0 ? null : start,
    index,
    gesture,
    (row) => row >= 0 && row < rows.length,
  )
  return { paths: Array.from(result.selected, (row) => rows[row]), anchor: rows[result.anchor] }
}

export type PatchRow = GitLineSelection & {
  oldText: string | null
  newText: string | null
  changed: boolean
  header?: string
  hunk?: { index: number; oldStart: number; oldCount: number; newStart: number; newCount: number }
}
function parseHunk(raw: string) {
  const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw)
  return match
    ? {
        oldStart: Number(match[1]),
        oldCount: Number(match[2] ?? 1),
        newStart: Number(match[3]),
        newCount: Number(match[4] ?? 1),
      }
    : undefined
}
/** Bounded rows; paired replacements make a selected after-line replace the matching before-line. */
export function patchRows(patch: string, limit: number, ignoreWhitespace = false): PatchRow[] {
  const rows: PatchRow[] = []
  let oldLine = 0,
    newLine = 0,
    started = false,
    hunkIndex = 0
  let removed: { line: number; text: string }[] = [],
    added: { line: number; text: string }[] = []
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length) && rows.length < limit; i++)
      rows.push({
        oldLine: removed[i]?.line ?? null,
        newLine: added[i]?.line ?? null,
        oldText: removed[i]?.text ?? null,
        newText: added[i]?.text ?? null,
        changed: true,
      })
    removed = []
    added = []
  }
  for (const raw of patchLines(patch)) {
    if (rows.length >= limit) break
    const hunk = parseHunk(raw)
    if (hunk) {
      flush()
      oldLine = hunk.oldStart
      newLine = hunk.newStart
      started = true
      rows.push({
        oldLine: null,
        newLine: null,
        oldText: null,
        newText: null,
        changed: false,
        header: raw,
        hunk: { index: ++hunkIndex, ...hunk },
      })
      continue
    }
    if (!started) continue
    if (raw.startsWith('-')) removed.push({ line: oldLine++, text: raw.slice(1) })
    else if (raw.startsWith('+')) added.push({ line: newLine++, text: raw.slice(1) })
    else if (raw.startsWith(' ')) {
      flush()
      rows.push({
        oldLine: oldLine++,
        newLine: newLine++,
        oldText: raw.slice(1),
        newText: raw.slice(1),
        changed: false,
      })
    }
    if (Math.max(removed.length, added.length) >= limit) {
      flush()
      break
    }
  }
  flush()
  if (ignoreWhitespace && rows.length < limit) return filterWhitespaceHunks(rows)
  return rows.slice(0, limit)
}

/** Remote patches have no git -w. Only compare existing pairs in complete, bounded hunks. */
function filterWhitespaceHunks(rows: readonly PatchRow[]) {
  const visible: PatchRow[] = []
  const strip = (text: string) => text.replace(/[ \t\r\f\v]+/g, '')
  let start = 0
  while (start < rows.length) {
    const { end, complete } = scanHunk(rows, start)
    const before = visible.length
    let ignored = false,
      changed = false
    for (let i = start; i < end; i++) {
      const row = rows[i]
      const { oldText, newText } = row
      if (
        complete &&
        row.changed &&
        oldText !== null &&
        newText !== null &&
        oldText !== newText &&
        strip(oldText) === strip(newText)
      ) {
        ignored = true
        visible.push({ ...row, changed: false })
      } else {
        changed ||= row.changed
        visible.push(row)
      }
    }
    if (ignored && !changed) visible.length = before
    start = end
  }
  return visible
}

/** Row selections stay in one hunk, including Ctrl/Command and Shift gestures. */
export function patchHunkIndex(rows: readonly PatchRow[], index: number) {
  for (let row = Math.min(index, rows.length - 1); row >= 0; row--) if (rows[row].hunk) return row
  return -1
}

function scanHunk(rows: readonly PatchRow[], index: number, changes?: GitLineSelection[]) {
  const hunk = rows[index]?.hunk
  let end = index + 1,
    oldCount = 0,
    newCount = 0
  for (; end < rows.length && !rows[end].header; end++) {
    const row = rows[end]
    if (row.oldLine !== null) oldCount++
    if (row.newLine !== null) newCount++
    if (row.changed) changes?.push({ oldLine: row.oldLine, newLine: row.newLine })
  }
  return { end, complete: hunk && oldCount === hunk.oldCount && newCount === hunk.newCount }
}

/** Only complete hunks may be applied through the existing line-selection API. */
export function hunkSelection(rows: readonly PatchRow[], index: number): GitLineSelection[] {
  if (!rows[index]?.hunk) return []
  const lines: GitLineSelection[] = []
  return scanHunk(rows, index, lines).complete ? lines : []
}

/** The selected patch's real line numbers, independent of blame attribution. */
export function changedPatchLines(patch: string, side: 'old' | 'new', maxLine: number) {
  const result = new Set<number>()
  let oldLine = 0,
    newLine = 0,
    started = false
  for (const raw of patchLines(patch)) {
    const hunk = parseHunk(raw)
    if (hunk) {
      oldLine = hunk.oldStart
      newLine = hunk.newStart
      started = true
    } else if (started) {
      if (raw.startsWith('-')) {
        if (side === 'old' && oldLine <= maxLine) result.add(oldLine)
        oldLine++
      } else if (raw.startsWith('+')) {
        if (side === 'new' && newLine <= maxLine) result.add(newLine)
        newLine++
      } else if (raw.startsWith(' ')) {
        oldLine++
        newLine++
      }
    }
  }
  return result
}

function* patchLines(patch: string) {
  let start = 0
  while (start < patch.length) {
    const end = patch.indexOf('\n', start)
    yield patch.slice(start, end < 0 ? patch.length : end)
    if (end < 0) return
    start = end + 1
  }
}
