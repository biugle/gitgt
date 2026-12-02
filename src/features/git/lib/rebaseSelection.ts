import type { GitRebaseEntry } from './ipc'
export function rebaseGroups(entries: GitRebaseEntry[]) {
  const groups: { first: number; last: number }[] = []
  for (let first = 0; first < entries.length;) {
    let last = first
    while (
      last + 1 < entries.length &&
      entries[last + 1].action === 'squash' &&
      entries[last + 1].segment === entries[first].segment
    )
      last++
    groups.push({ first, last })
    first = last + 1
  }
  return groups
}
export function squashRebaseSelection(entries: GitRebaseEntry[], selected: ReadonlySet<number>) {
  const indices = [...selected]
    .filter((index) => index >= 0 && index < entries.length)
    .sort((a, b) => a - b)
  if (
    !indices.length ||
    indices.some((index, position) => position > 0 && index !== indices[position - 1] + 1)
  )
    return null
  const low = indices[0],
    high = indices.at(-1)!
  if (low === 0 && high === 0) return null
  let base = Math.max(0, low - 1)
  while (base > 0 && entries[base].action === 'squash') base--
  if (
    entries
      .slice(base, high + 1)
      .some(
        (entry) =>
          entry.parents.length > 1 ||
          entry.segment !== entries[base].segment ||
          entry.action === 'drop',
      )
  )
    return null
  return {
    first: base,
    last: high,
    entries: entries.map((entry, index) =>
      indices.includes(index) && index !== base
        ? { ...entry, action: 'squash' as const, message: null }
        : entry,
    ),
  }
}
