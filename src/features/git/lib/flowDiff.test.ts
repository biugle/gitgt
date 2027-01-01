import { expect, it } from 'vitest'
import { editedRange, flowFrame, flowGeometry } from './flowDiff'
import { patchRows } from './gitLineSelection'

it('follows compact columns monotonically across uneven changes, keeping matching rows in view', () => {
  for (const deleted of [0, 1, 30, 510]) {
    for (const added of [0, 1, 10, 495]) {
      const patch =
        '@@ -1 +1 @@\n front\n' +
        '-old\n'.repeat(deleted) +
        '+new\n'.repeat(added) +
        ' middle\n' +
        '-old\n'.repeat(added) +
        '+new\n'.repeat(deleted) +
        ' end\n'
      const rows = patchRows(patch, 3000)
      for (const height of [160, 401]) {
        const geometry = flowGeometry(rows, height, 22, 28)
        const { track } = geometry
        const length = track[rows.length]
        const last = flowFrame(geometry, length, height)
        for (const side of ['old', 'new'] as const) {
          expect(last[side].top).toBe(Math.max(0, geometry[side].offsets[rows.length] - height))
          expect(last[side].indices.at(-1)).toBe(rows.length - 1)
        }
        let previous = flowFrame(geometry, 0, height)
        for (let step = 1; step <= 20; step++) {
          const frame = flowFrame(geometry, (length * step) / 20, height)
          for (const side of ['old', 'new'] as const) {
            expect(frame[side].top).toBeGreaterThanOrEqual(previous[side].top)
            expect(frame[side].indices.length).toBeLessThan(height / 22 + 16)
            expect(
              frame[side].indices.every(
                (i) => rows[i].header || rows[i][side === 'old' ? 'oldText' : 'newText'] !== null,
              ),
            ).toBe(true)
          }
          previous = frame
        }
        for (const i of [1, 2 + Math.max(added, deleted), rows.length - 1]) {
          const centered = flowFrame(geometry, track[i], height)
          for (const side of ['old', 'new'] as const) {
            expect(centered[side].indices).toContain(i)
            expect(centered[side].offsets[i] - centered[side].top).toBeGreaterThanOrEqual(0)
            expect(centered[side].offsets[i + 1] - centered[side].top).toBeLessThanOrEqual(height)
          }
        }
      }
    }
  }
})

it('preserves Unicode and equal parts of changed rows without decorating context', () => {
  for (const [before, after, oldPart, newPart] of [
    ['🐈', '🐕', '🐈', '🐕'],
    ['12', '123', '', '3'],
    ['😀abc', '😀', 'abc', ''],
  ]) {
    const rows = patchRows(
      `@@ -1,2 +1,2 @@\n-const a = "${before}"\n+const a = "${after}"\n value\n`,
      100,
    )
    const old = editedRange(rows[1], 'old')
    const next = editedRange(rows[1], 'new')
    expect(old ? rows[1].oldText!.slice(...old) : '').toBe(oldPart)
    expect(next ? rows[1].newText!.slice(...next) : '').toBe(newPart)
    expect(editedRange(rows[2], 'old')).toBeUndefined()
  }
})

it('extends each one-sided block once at its own gutter, including hunk boundaries', () => {
  const rows = patchRows(
    '@@ -1,4 +1,6 @@\n+first\n+second\n context\n-removed\n context\n-before\n+after\n+extra\n' +
      '@@ -9 +10,0 @@\n-removed\n',
    100,
  )
  const frame = flowFrame(flowGeometry(rows, 400, 22, 28), 0, 400)
  expect(frame.old.guides.map(({ change, top }) => [change, top])).toEqual([
    ['add', 28],
    ['add', 116],
  ])
  expect(frame.new.guides.map(({ change, top }) => [change, top])).toEqual([
    ['delete', 94],
    ['delete', 188],
  ])
  expect(frame.old.indices).toHaveLength(7)
  expect(frame.new.indices).toHaveLength(8)
})

it.each(['add', 'delete'] as const)(
  'clips %s guides to the visible tip without snapping offscreen endpoints to an edge',
  (change) => {
    const [side, mark, opposite] =
      change === 'add' ? (['old', '+', '-'] as const) : (['new', '-', '+'] as const)
    const many = (opposite + 'many\n').repeat(10)
    const rows = patchRows(
      '@@ -1 +1 @@\n' + many + ' before\n' + mark + 'single\n after\n' + many,
      100,
    )
    const geometry = flowGeometry(rows, 100, 22, 28)
    const at = (top: number) => flowFrame(geometry, top, 100)[side].guides.map((g) => g.top)
    // The opposite column fits entirely in the viewport. The marker follows
    // the scrolling column at a hunk header plus eleven code rows.
    expect(at(169)).toEqual([])
    expect(at(170)).toEqual([99])
    expect(at(210)).toEqual([60])
    expect(at(270)).toEqual([0])
    expect(at(271)).toEqual([])
  },
)

it('bounds guides to visible missing rows on large alternating patches', () => {
  const rows = patchRows('@@ -1 +1 @@\n' + ' same\n+extra\n'.repeat(1200), 3000)
  const geometry = flowGeometry(rows, 155, 22, 28)
  const limit = geometry.track.at(-1)!
  for (const top of [0, 21, limit / 2, limit - 10, limit]) {
    const { old, new: next, ribbons } = flowFrame(geometry, top, 155)
    expect(next.guides).toHaveLength(0)
    expect(old.guides.length).toBeLessThanOrEqual(8)
    expect(old.guides.length).toBeGreaterThan(0)
    for (const guide of old.guides) {
      expect(guide.top).toBeGreaterThanOrEqual(0)
      expect(guide.top).toBeLessThan(155)
      expect(ribbons.some(({ start }) => start === guide.start)).toBe(true)
    }
  }
})
