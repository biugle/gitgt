import { describe, expect, it } from 'vitest'
import { changedPatchLines, hunkSelection, patchRows, selectDiffRows } from './gitLineSelection'

describe('Git line selection', () => {
  const plain = { ctrlKey: false, metaKey: false, shiftKey: false }
  it('supports Ctrl and Command toggles independently and Shift ranges over changed rows', () => {
    const selectable = (index: number) => index !== 2
    const first = selectDiffRows(new Set(), null, 1, plain, selectable)
    const ctrl = selectDiffRows(
      first.selected,
      first.anchor,
      4,
      { ...plain, ctrlKey: true },
      selectable,
    )
    expect([...ctrl.selected]).toEqual([1, 4])
    const command = selectDiffRows(
      ctrl.selected,
      ctrl.anchor,
      1,
      { ...plain, metaKey: true },
      selectable,
    )
    expect([...command.selected]).toEqual([4])
    const range = selectDiffRows(
      command.selected,
      command.anchor,
      5,
      { ...plain, shiftKey: true },
      selectable,
    )
    expect([...range.selected]).toEqual([1, 3, 4, 5])
  })
  it('pairs replacements and caps pathological hunks without allocating their complete rows', () => {
    const patch = '@@ -1,3 +1,4 @@\n same\n-old\n+new\n+extra\n tail\n'
    const rows = patchRows(patch, 20)
    expect(rows.find((row) => row.oldText === 'old')).toMatchObject({
      newText: 'new',
      oldLine: 2,
      newLine: 2,
    })
    expect(rows.find((row) => row.newText === 'extra')).toMatchObject({ oldLine: null, newLine: 3 })
    expect(patchRows('@@ -0,0 +1,10000 @@\n' + '+x\n'.repeat(10000), 100)).toHaveLength(100)
  })
  it.each([
    ['a b', 'ab'],
    ['\ta b ', 'a\tb'],
    ['a\r', 'a'],
    [' ', ''],
  ])('ignores only paired whitespace edits from %j to %j in a remote patch', (before, after) => {
    const patch =
      `@@ -1 +1 @@\n-${before}\n+${after}\n` +
      `@@ -21,3 +27,3 @@\n keep\n-${before}\n-old\n+${after}\n+new\n`
    const rows = patchRows(patch, 20, true)
    expect(rows).toMatchObject([
      { header: '@@ -21,3 +27,3 @@' },
      { oldLine: 21, newLine: 27, changed: false },
      { oldLine: 22, newLine: 28, oldText: before, newText: after, changed: false },
      { oldLine: 23, newLine: 29, oldText: 'old', newText: 'new', changed: true },
    ])
    expect(patchRows(patch, 20).filter((row) => row.changed)).toHaveLength(3)
  })
  it.each([
    '@@ -1 +1,2 @@\n-a\n+ a\n+\n',
    '@@ -1,2 +1 @@\n-a\n- \n+ a\n',
    '@@ -1 +1 @@\n-a\u00a0b\n+ab\n',
    '@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n',
    '@@ -1,2 +1,2 @@\n- a\n+a\n',
  ])('retains unpaired lines, non-ASCII differences and incomplete hunks in %j', (patch) => {
    expect(patchRows(patch, 20, true).some((row) => row.changed)).toBe(true)
  })
  it('does not report an empty diff when a row limit cuts off later changes', () => {
    const patch = '@@ -1 +1 @@\n-a\n+ a\n@@ -10 +10 @@\n-old\n+new\n'
    expect(patchRows(patch, 2, true)).toEqual(patchRows(patch, 2))
  })
  it('numbers separate hunks and selects only complete changes with their original coordinates', () => {
    const patch = '@@ -4,2 +4,3 @@\n keep\n-old\n+one\n+two\n@@ -12,2 +13 @@\n-gone\n keep\n'
    const rows = patchRows(patch, 20)
    const headers = rows.flatMap((row, i) => (row.hunk ? [i] : []))
    expect(headers.map((i) => rows[i].hunk?.index)).toEqual([1, 2])
    expect(hunkSelection(rows, headers[0])).toEqual([
      { oldLine: 5, newLine: 5 },
      { oldLine: null, newLine: 6 },
    ])
    expect(hunkSelection(rows, headers[1])).toEqual([{ oldLine: 12, newLine: null }])
    expect(hunkSelection(patchRows(patch, 3), 0)).toEqual([])
    expect([...changedPatchLines(patch, 'new', 100)]).toEqual([5, 6])
    expect([...changedPatchLines(patch, 'old', 100)]).toEqual([5, 12])
    expect([...changedPatchLines(patch, 'new', 5)]).toEqual([5])
  })
})

import { selectListedRows } from './gitLineSelection'

it('uses displayed order and preserves explicit nonadjacent selections', () => {
  const rows = ['c', 'a', 'd', 'b']
  const plain = { ctrlKey: false, metaKey: false, shiftKey: false }
  const range = selectListedRows(rows, ['a'], 'a', 'b', { ...plain, shiftKey: true })
  expect(range).toEqual({ paths: ['a', 'd', 'b'], anchor: 'a' })
  const toggled = selectListedRows(rows, range.paths, range.anchor, 'd', {
    ...plain,
    metaKey: true,
  })
  expect(toggled.paths).toEqual(['a', 'b'])
  expect(
    selectListedRows(rows, toggled.paths, 'missing', 'c', { ...plain, shiftKey: true }).paths,
  ).toEqual(['c'])
})
