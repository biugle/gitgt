import { patchRows } from './gitLineSelection'
import { budget } from './memoryBudget'

type Cell = { line: number; text: string; changed: boolean }
type Group = { base?: string; cells: (Cell | null | undefined)[]; insertions: Cell[][] }

// Use gaps *before* a base line as anchors. Insertions do not consume a base
// position, including an insertion at the beginning of an empty document.
export function alignThree(patches: string[]) {
  const anchors = new Map<number, Group>()
  function anchor(at: number) {
    let group = anchors.get(at)
    if (!group) {
      group = { cells: [undefined, undefined], insertions: [[], []] }
      anchors.set(at, group)
    }
    return group
  }
  const cap = budget.diffRows()
  for (const [side, patch] of patches.entries()) {
    const rows = patchRows(patch, cap + 1)
    if (rows.length > cap || (patch && !rows.some((row) => row.hunk))) return
    let cursor = 1
    for (const row of rows) {
      if (row.hunk) {
        cursor = row.hunk.oldStart + Number(row.hunk.oldCount === 0)
        continue
      }
      const cell =
        row.newLine === null
          ? null
          : { line: row.newLine, text: row.newText!, changed: row.changed }
      if (row.oldLine === null) {
        if (cell) anchor(cursor).insertions[side].push(cell)
      } else {
        const group = anchor(row.oldLine)
        group.base = row.oldText!
        group.cells[side] = cell
        cursor = row.oldLine + 1
      }
    }
  }
  const result: { cells: (Cell | null)[]; gap: boolean }[] = []
  const offset = [0, 0]
  let previous = 0
  for (const [line, group] of [...anchors].sort(([a], [b]) => a - b)) {
    const [second, third] = group.insertions
    let gap = line > previous + 1
    for (let i = 0; i < Math.max(second.length, third.length); i++) {
      result.push({ cells: [null, second[i] ?? null, third[i] ?? null], gap })
      gap = false
    }
    for (const side of [0, 1]) offset[side] += group.insertions[side].length
    if (group.base !== undefined) {
      const text = group.base
      const sides = group.cells.map((cell, side) => {
        if (cell) return cell
        // A missing entry inside a hunk is a deletion; outside it the
        // counterpart is the unchanged base, shifted by earlier edits.
        if (cell === null) {
          offset[side]--
          return null
        }
        return { text, line: line + offset[side], changed: false }
      })
      result.push({
        cells: [{ line, text, changed: sides.some((cell) => !cell || cell.changed) }, ...sides],
        gap,
      })
    }
    previous = line
    if (result.length > cap) return
  }
  return result
}
