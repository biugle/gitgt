import { expect, it } from 'vitest'
import { alignThree } from './threeTextDiff'

const patchA = '@@ -1,3 +1,4 @@\n+first\n one\n-two\n+TWO\n three\n'
const patchB = '@@ -1,3 +1,3 @@\n one\n-two\n three\n+last\n'
it('aligns adjacent edits and leading and trailing inserts against a single shared source', () => {
  const lines = alignThree([patchA, patchB])!
  expect(lines.map((row) => row.cells.map((c) => c?.text ?? null))).toEqual([
    [null, 'first', null],
    ['one', 'one', 'one'],
    ['two', 'TWO', null],
    ['three', 'three', 'three'],
    [null, null, 'last'],
  ])
  expect(lines.map((r) => r.cells.map((c) => c?.line ?? null))).toEqual([
    [null, 1, null],
    [1, 2, 1],
    [2, 3, null],
    [3, 4, 2],
    [null, null, 3],
  ])
})
it('aligns disjoint changes with the shifted unchanged side, and keeps empty bases', () => {
  const late = '@@ -20 +20 @@\n-end\n+END\n'
  for (const [a, b] of [
    [patchA, late],
    [late, patchA],
  ]) {
    const rows = alignThree([a, b])!
    expect(rows.at(-1)?.gap).toBe(true)
    expect(rows.at(-1)?.cells.map((c) => c?.line)).toEqual(a === late ? [20, 20, 21] : [20, 21, 20])
  }
  expect(
    alignThree(['@@ -0,0 +1 @@\n+left\n', '@@ -0,0 +1 @@\n+right\n'])?.[0].cells.map(
      (c) => c?.text,
    ),
  ).toEqual([undefined, 'left', 'right'])
  expect(alignThree(['', ''])).toEqual([])
  expect(alignThree(['invalid', ''])).toBeUndefined()
})
