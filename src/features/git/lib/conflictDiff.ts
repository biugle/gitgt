export type ConflictDiff = { added: Set<number>; removed: Map<number, string[]> }
export type ConflictContext = { kind: 'context' | 'added' | 'removed'; text: string }

/** Anchor deletions before their next worktree line; keep normal edits outside marker blocks. */
export function conflictDiff(patch: string): ConflictDiff {
  const added = new Set<number>(),
    removed = new Map<number, string[]>()
  let line = 0,
    active = false
  for (const raw of patch.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(raw)
    if (hunk) {
      // A deletion-only hunk names the line before the empty worktree range.
      line = Number(hunk[1]) + (hunk[2] === '0' ? 1 : 0)
      active = true
      continue
    }
    if (!active) continue
    if (raw.startsWith('-')) {
      const lines = removed.get(line) ?? []
      lines.push(raw.slice(1) + '\n')
      removed.set(line, lines)
    } else if (raw.startsWith('+')) {
      added.add(line)
      line++
    } else if (raw.startsWith(' ')) line++
  }
  return { added, removed }
}

export function conflictContext(
  text: string,
  firstLine: number,
  diff: ConflictDiff,
  includeEnd = false,
): ConflictContext[] {
  const groups: ConflictContext[] = []
  const append = (kind: ConflictContext['kind'], value: string) => {
    if (!value) return
    const last = groups[groups.length - 1]
    if (last?.kind === kind) last.text += value
    else groups.push({ kind, text: value })
  }
  let line = firstLine
  for (const value of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    append('removed', (diff.removed.get(line) ?? []).join(''))
    append(diff.added.has(line) ? 'added' : 'context', value)
    line++
  }
  if (includeEnd) append('removed', (diff.removed.get(line) ?? []).join(''))
  return groups
}
