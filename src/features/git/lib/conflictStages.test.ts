import { expect, it } from 'vitest'
import { compareStages, stages } from './conflictStages'

it('aligns independent insertions, replacements and deletions against exact stage one context', () => {
  const { rows, differences } = compareStages({
    base: 'a\nold\nkeep\ndrop\nz\n',
    ours: 'a\nnew\nkeep\nz\n',
    theirs: 'first\na\nold\nkeep\ndrop\nz\n',
    truncated: false,
  })
  expect(rows.map((row) => stages.map((stage) => row[stage]?.number ?? null))).toEqual([
    [null, null, 1],
    [1, 1, 2],
    [2, 2, 3],
    [3, 3, 4],
    [4, null, 5],
    [5, 4, 6],
  ])
  expect(differences).toEqual([0, 2, 4])
})

it('never duplicates or loses stage lines across missing, repeated, CRLF and unequal sides', () => {
  const options = [
    null,
    '',
    'a\n',
    'b\r\na\n',
    'a\nb',
    'repeat\n'.repeat(24) + 'tail\n',
    'repeat\n'.repeat(15) + 'edit\n' + 'repeat\n'.repeat(9) + 'tail\n',
  ]
  for (const base of options)
    for (const ours of options)
      for (const theirs of options) {
        const data = { base, ours, theirs, truncated: false }
        const { rows, differences } = compareStages(data)
        for (const stage of stages) {
          const cells = rows.flatMap((row) => row[stage] ?? [])
          expect(cells.map((c) => c.value).join('')).toBe(data[stage] ?? '')
          expect(cells.every((c, i) => c.number === i + 1)).toBe(true)
        }
        if (base === ours && ours === theirs) expect(differences).toEqual([])
      }
})
