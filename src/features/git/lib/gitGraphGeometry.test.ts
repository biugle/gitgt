import { expect, it } from 'vitest'
import {
  GRAPH_LANE_WIDTH,
  GRAPH_MAX_LANES,
  graphLaneX,
  graphRowPathsByRow,
  graphVisiblePaths,
  layoutGitGraphWithState,
  type GraphLinePath,
} from './gitGraphLayout'
import type { GitGraphCommit } from './ipc'

const commit = (sha: string, ...parents: string[]): GitGraphCommit => ({
  sha,
  parents,
  author: '',
  email: '',
  subject: 'not part of the geometry',
  time: 0,
})
const lanes = Array.from({ length: GRAPH_MAX_LANES }, (_, lane) => lane)
const arms = (count: number) => lanes.slice(0, count).map((lane) => 'b' + lane)

// Two consecutive joins recycle 1 then 2 lanes; the latter also fans out to
// three existing paths. A third join shifts survivors three slots to the left.
function nestedJoins(count: number) {
  const branches = arms(count)
  return [
    commit('start', ...branches),
    commit('b0', 'top'),
    commit('b1', 'top'),
    commit('top', 'join'),
    commit('b2', 'join'),
    commit('b3', 'join'),
    commit('join', 'inner', 'b5', 'b6', 'b9'),
    commit('inner', 'next'),
    commit('b4', 'next'),
    commit('b5', 'next'),
    commit('b6', 'next'),
    commit('next', 'end'),
    ...branches.slice(7).map((branch) => commit(branch, 'end')),
    commit('end'),
  ]
}

function segment({ d, startLane, endLane, startY, endY }: GraphLinePath) {
  const [m, x0, y0, c, x1, y1, x2, y2, x3, y3] = d.split(' ')
  const start = graphLaneX(startLane),
    end = graphLaneX(endLane)
  if (m !== 'M' || c !== 'C' || +x0 !== start || +x3 !== end || +y0 !== startY || +y3 !== endY)
    throw new Error('Broken endpoint: ' + d)
  const ratio = (+y1 - startY) / (endY - startY)
  const lastRatio = (endY - +y2) / (endY - startY)
  if (!(ratio > 0 && lastRatio > 0 && ratio + lastRatio < 1))
    throw new Error('Non-monotone controls: ' + d)
  const curvature = (dx: number, dy: number) =>
    (2 * (dx * (+y2 - +y1) - dy * (+x2 - +x1))) / (3 * Math.hypot(dx, dy) ** 3)
  return {
    ratio,
    lastRatio,
    startCurvature: curvature(+x1 - start, +y1 - startY),
    endCurvature: -curvature(end - +x2, endY - +y2),
    controls: [+x0, +x1, +x2, +x3],
    startSlope: (+x1 - start) / Math.abs(+y1 - startY),
    endSlope: (end - +x2) / Math.abs(endY - +y2),
    x(t: number) {
      const u = 1 - t
      return u ** 3 * +x0 + 3 * u * u * t * +x1 + 3 * u * t * t * +x2 + t ** 3 * +x3
    },
  }
}

function curve(path: GraphLinePath) {
  const c = segment(path)
  if (c.ratio >= 0.5 || Math.abs(c.lastRatio - c.ratio) > 1e-9)
    throw new Error('Asymmetric controls: ' + path.d)
  if (c.startSlope || c.endSlope) throw new Error('Broken vertical tangent: ' + path.d)
  return c
}

it('keeps the complete lane grid monotone and tangent in either direction at all densities', () => {
  for (const pivot of lanes) {
    const active = arms(GRAPH_MAX_LANES)
    const merge = commit(active[pivot], 'first', ...active.filter((_, i) => i !== pivot))
    const seed = active.map((sha, colorLane) => ({ sha, colorLane }))
    for (const ascending of [false, true]) {
      const { rows, truncated } = layoutGitGraphWithState([merge], ascending, false, true, seed)
      expect(truncated).toBe(false)
      for (const height of [22, 28, 36]) {
        const fan = graphRowPathsByRow(rows, ascending, height)[0].filter(
          (p) => p.fromSha === merge.sha,
        )
        expect(fan.map((p) => p.toSha)).toEqual(merge.parents)
        expect(fan[0].d).toBe(
          `M ${graphLaneX(pivot)} ${height / 2} L ${graphLaneX(pivot)} ${ascending ? 0 : height}`,
        )
        for (const edge of fan.slice(1)) {
          expect(edge.startY).toBe(height / 2)
          expect(edge.endY).toBe(ascending ? 0 : height)
        }
        const sides = fan.slice(1).map(curve)
        expect(new Set(sides.map((p) => p.ratio)).size).toBe(1)
        for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
          const s = t * t * (3 - 2 * t)
          const errors = sides.map((p, i) =>
            Math.abs(
              p.x(t) - graphLaneX(pivot) - s * (graphLaneX(fan[i + 1].endLane) - graphLaneX(pivot)),
            ),
          )
          expect(Math.max(...errors)).toBeLessThan(1e-9)
        }
      }
    }
  }
})

it('keeps nested compaction ordered through a page cut, a viewport cut and a direction swap', () => {
  for (const count of [24, 64]) {
    const data = nestedJoins(count)
    const prefix = layoutGitGraphWithState(data.slice(0, 6), false, false)
    for (const ascending of [false, true]) {
      const order = (list: GitGraphCommit[]) => (ascending ? [...list].reverse() : list)
      const full = layoutGitGraphWithState(order(data), ascending, false)
      const page = layoutGitGraphWithState(
        order(data.slice(6)),
        ascending,
        false,
        true,
        prefix.lanes,
      )
      expect(full.truncated || page.truncated).toBe(false)
      expect(page.rows).toEqual(ascending ? full.rows.slice(0, -6) : full.rows.slice(6))
      for (const height of [22, 28, 36]) {
        const paths = graphRowPathsByRow(page.rows, ascending, height)
        const index = page.rows.findIndex((row) => row.commit.sha === 'join')
        const visible = graphVisiblePaths(paths, index, index + 1, height, false)
        const group = (name: string) =>
          visible.filter((p) => p.id.startsWith(name + ':join:') && p.startLane !== p.endLane)
        const compact = group('through'),
          enter = group('incoming'),
          leave = group('edge')
        // The preceding join already released one lane; this node consumes three.
        expect([compact.length, enter.length, leave.length]).toEqual([count - 4, 2, 3])
        expect(leave.map((path) => path.toSha)).toEqual(['b5', 'b6', 'b9'])
        for (const bundle of [compact, enter, leave]) {
          const curves = bundle.map(curve)
          expect(new Set(curves.map((c) => c.ratio)).size).toBe(1)
          for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) {
            const s = t * t * (3 - 2 * t)
            const gaps = curves.slice(1).map((right, i) => {
              const gap = right.x(t) - curves[i].x(t)
              const a = bundle[i],
                b = bundle[i + 1]
              const expected =
                GRAPH_LANE_WIDTH *
                ((1 - s) * (b.startLane - a.startLane) + s * (b.endLane - a.endLane))
              return gap > 0 && Math.abs(gap - expected) < 1e-9
            })
            expect(gaps.every(Boolean)).toBe(true)
          }
        }
        // Parallel arrivals at a shared ancestor must all reach that node,
        // even after the branch columns and colors have moved independently.
        const endIndex = page.rows.findIndex((row) => row.commit.sha === 'end')
        const arrivals = paths[endIndex].filter((path) => path.id.startsWith('incoming:end:'))
        expect(arrivals).toHaveLength(count - 6)
        expect(arrivals.every((p) => p.endLane === 0 && p.toSha === 'end')).toBe(true)
      }
    }
  }
})

it('opens the perpendicular gap at the tightest part of a parallel bundle without moving endpoints', () => {
  const branches = arms(24)
  const data = [
    commit('start', ...branches),
    ...branches.slice(0, 9).map((sha) => commit(sha, 'pivot')),
    commit('pivot', 'main'),
  ]
  const { rows } = layoutGitGraphWithState(data, false, false)
  for (const height of [22, 28, 36]) {
    const shifts = graphRowPathsByRow(rows, false, height)
      .at(-1)!
      .filter((p) => p.id.startsWith('through:'))
    expect(shifts).toHaveLength(15)
    expect(shifts.every((p) => p.startLane - p.endLane === 8 && p.colorLane === p.startLane)).toBe(
      true,
    )
    const { ratio } = curve(shifts[0])
    // At the midpoint, dx/dy = D / (H * (1-rho)). Do not trade readable
    // spacing for a near-corner at the vertical shoulders of a wide transfer.
    const spacing = (rho: number) =>
      GRAPH_LANE_WIDTH / Math.hypot(1, (8 * GRAPH_LANE_WIDTH) / (height * (1 - rho)))
    expect(spacing(ratio)).toBeGreaterThan(2)
    expect(spacing(ratio)).toBeGreaterThan(1.15 * spacing(0.38))
    expect(3 * ratio).toBeGreaterThanOrEqual(0.66)
  }
})

it('never serializes invalid coordinates and keeps zero-height transfers straight', () => {
  for (const invalid of [NaN, Infinity, -1, 1.2, GRAPH_MAX_LANES])
    expect(() => graphLaneX(invalid)).toThrow(RangeError)
  const { rows } = layoutGitGraphWithState([commit('m', 'a', 'b', 'c')], false, false)
  for (const invalid of [NaN, Infinity, -1])
    expect(() => graphRowPathsByRow(rows, false, invalid)).toThrow(RangeError)
  expect(
    graphRowPathsByRow(rows, false, 0)
      .flat()
      .every((p) => p.d.includes(' L ')),
  ).toBe(true)
})

it('keeps a dirty marker without drawing to an omitted HEAD beyond the last lane', () => {
  for (const count of [GRAPH_MAX_LANES - 1, GRAPH_MAX_LANES, GRAPH_MAX_LANES + 1]) {
    const branches = Array.from({ length: count }, (_, i) => 'b' + i)
    const history = [
      commit('*', 'head'),
      commit('tip', ...branches),
      commit('b0', 'q', 'head'),
      commit('head'),
    ]
    const { rows, truncated } = layoutGitGraphWithState(history, false, false, false, [], 'tip')
    const overflow = count >= GRAPH_MAX_LANES
    expect(rows[0].commit.sha).toBe('*')
    expect(truncated).toBe(overflow)
    expect(Boolean(rows.at(-1)?.nodeOmitted)).toBe(overflow)
    for (const height of [22, 28, 36]) {
      const paths = graphRowPathsByRow(rows, false, height)
      if (overflow) {
        expect(paths[0]).toHaveLength(0)
        expect(paths.at(-1)).toHaveLength(GRAPH_MAX_LANES)
      } else {
        expect(paths[0][0]).toMatchObject({ working: true, endLane: GRAPH_MAX_LANES - 1 })
      }
    }
  }
})

// Zero-based lanes at the entry boundary of each marked region. Supply a
// continuation, not a fabricated merge between independent branch tips.
const examples = [
  {
    count: 20,
    first: [4, 7, 10, 12, 13, 15],
    second: [9, 18], // compact to 7 and 12 before the second event
    survivors: [
      [5, 6, 8, 9, 11, 14, 16, 17, 18, 19],
      [8, 9, 10, 11, 13],
    ],
  },
  {
    count: 29,
    first: [5, 7, 9, 11, 12, 13, 19, 20, 28],
    second: [],
    survivors: [[6, 8, 10, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27]],
  },
]

// Sample the *serialized* fillets and their actual line.
// The artificial boundary is on the line, not an extra bend. Q controls are
// shared in y and retain their order in x unless two endpoints really swap.
function compactRoute(first: GraphLinePath, last?: GraphLinePath, aligned = false) {
  const parse = (p: GraphLinePath) =>
    p.d
      .split(' ')
      .filter((v) => !/^[MLQ]$/.test(v))
      .map(Number)
  const begin = graphLaneX(first.startLane),
    end = graphLaneX(last?.endLane ?? first.endLane)
  const direction = Math.sign(first.endY - first.startY)
  const fan = Boolean(first.toSha)
  const a = parse(first)
  if (last) {
    const b = parse(last)
    expect(first.d.replace(/[ .\d-]/g, '')).toBe(aligned ? 'MQL' : 'MLQL')
    expect(last.d.replace(/[ .\d-]/g, '')).toBe(last.toSha ? 'MLQ' : 'MLQL')
    expect(last.startY).toBe(first.endY)
    expect(last.colorLane).toBe(first.colorLane)
    expect(last.startLane).toBe(first.endLane)
    const [cutX, cutY] = a.splice(-2)
    expect(cutY).toBe(first.endY)
    expect(b.splice(0, 2)).toEqual([cutX, cutY])
    const t = (cutY - a.at(-1)!) / (b[1] - a.at(-1)!)
    expect(t).toBeGreaterThan(0)
    expect(t).toBeLessThan(1)
    expect(Math.abs(cutX - (a.at(-2)! * (1 - t) + b[0] * t))).toBeLessThan(0.000501)
    if (!last.toSha) expect(b.splice(-2)).toEqual([end, last.endY])
    a.push(...b)
  } else expect(first.d.replace(/[ .\d-]/g, '')).toBe(fan || aligned ? 'MQLQ' : 'MLQLQ')
  if (!fan && !aligned) expect(a.splice(0, 2)).toEqual([begin, first.startY])
  const [x, y, c1, u, p, v, q, w, c2, z, x2, y2] = a
  expect([x, c1, c2, x2]).toEqual([begin, begin, end, end])
  expect(y).toBeCloseTo(fan || aligned ? first.startY : (first.startY + first.endY) / 2, 6)
  expect(y2).toBe(last ? (last.toSha ? last.endY : (last.startY + last.endY) / 2) : first.endY)
  const ys = [y, u, v, w, z, y2].map((n) => direction * n)
  expect(ys).toEqual([...ys].sort((a, b) => a - b))
  expect([x, p, q, x2]).toEqual([x, p, q, x2].sort((a, b) => b - a))
  expect(Math.abs(v - y)).toBeLessThanOrEqual(4.001)
  expect(Math.abs(w - y2)).toBeLessThanOrEqual(4.001)
  expect((w - v) / (y2 - y)).toBeGreaterThanOrEqual(0.519)
  expect((p + q) / 2).toBeCloseTo((begin + end) / 2, 6)
  expect((v + w) / 2).toBeCloseTo((y + y2) / 2, 6)
  // Tangents on the line and both fillets agree within serialization noise.
  const angle = (dx: number, dy: number) => Math.atan2(Math.abs(dy), Math.abs(dx))
  expect(Math.abs(angle(p - x, v - u) - angle(q - p, w - v))).toBeLessThan(0.001)
  expect(Math.abs(angle(x2 - q, z - w) - angle(q - p, w - v))).toBeLessThan(0.001)
  return { controls: [x, p, q, x2], ys }
}

// Qs use the midpoint ordinate, so each interval can be sampled directly
// in screen y even at the artificial row cut.
function sampledRoute(first: GraphLinePath, last?: GraphLinePath) {
  const sign = Math.sign(first.endY - first.startY)
  let x = graphLaneX(first.startLane),
    y = 0,
    angle = 0
  const parts: Array<{ to: number; at: (height: number) => number }> = []
  for (const path of last ? [first, last] : [first]) {
    const points = path.d.split(' ')
    const ordinate = () => {
      const value = Number(points.shift())
      return sign > 0 ? value - first.startY : first.startY - value
    }
    expect([points.shift(), Number(points.shift()), ordinate()]).toEqual(['M', x, y])
    while (points.length) {
      const command = points.shift()
      expect(['Q', 'L']).toContain(command)
      const left = x,
        top = y
      const control = command === 'Q' ? [Number(points.shift()), ordinate()] : undefined
      const right = Number(points.shift()),
        bottom = ordinate()
      const [cx, cy] = control ?? [(left + right) / 2, (top + bottom) / 2]
      expect(bottom).toBeGreaterThan(top)
      expect(cy).toBeCloseTo((top + bottom) / 2, 10)
      expect([left, cx, right]).toEqual([left, cx, right].sort((a, b) => b - a))
      expect(Math.abs(Math.atan2(cx - left, cy - top) - angle)).toBeLessThan(0.001)
      angle = Math.atan2(right - cx, bottom - cy)
      parts.push({
        to: bottom,
        at(height) {
          const t = (height - top) / (bottom - top)
          return left * (1 - t) ** 2 + 2 * cx * t * (1 - t) + right * t * t
        },
      })
      x = right
      y = bottom
    }
  }
  expect([x, y, angle]).toEqual([
    graphLaneX((last ?? first).endLane),
    sign * ((last ?? first).endY - first.startY),
    0,
  ])
  return {
    x: graphLaneX(first.startLane),
    height: y,
    at: (h: number) => parts.find((p) => p.to >= h)!.at(h),
  }
}

it('synchronizes adjacent joins and preserves single wide bundles, lane identity and crossings', () => {
  for (const { count, first, second, survivors } of examples) {
    const seed = arms(count).map((name, colorLane) => ({
      sha: !colorLane || first.includes(colorLane) ? 'a' : second.includes(colorLane) ? 'b' : name,
      colorLane,
    }))
    const data = [commit('a', 'b'), commit('b', 'c'), commit('c', 'd')]
    for (const ascending of [false, true]) {
      const { rows, lanes, truncated } = layoutGitGraphWithState(
        ascending ? [...data].reverse() : data,
        ascending,
        false,
        true,
        seed,
      )
      expect(truncated).toBe(false)
      expect(lanes.map((l) => l?.colorLane)).toEqual(
        seed.map((s) => s.colorLane).filter((i) => !first.includes(i) && !second.includes(i)),
      )
      for (const height of [22, 28, 36]) {
        const buckets = graphRowPathsByRow(rows, ascending, height)
        const index = ascending ? 2 : 0
        const seen = graphVisiblePaths(buckets, index, index + 1, height, false)
        const [left, right, rest] = ascending ? [...buckets].reverse() : buckets
        const moving = (list: GraphLinePath[]) =>
          list.filter((p) => p.startLane !== p.endLane && !p.toSha)
        for (const [i, selected] of survivors.entries()) {
          const original = moving(i ? right : left)
          expect(original.map((p) => p.startLane)).toEqual(selected)
          expect(original.map((p) => p.endLane)).toEqual(
            selected.map((_, j) => selected[0] - 1 + j),
          )
        }
        const fans = left.filter((p) => p.toSha === 'a' && p.startLane !== 0)
        expect(fans.map((p) => p.startLane)).toEqual(first)
        expect(
          right.filter((p) => p.toSha === 'b' && p.startLane !== 0).map((p) => p.startLane),
        ).toEqual(second.length ? [7, 12] : [])
        const sampled = fans.map((p) => sampledRoute(p))
        const routes = moving(left).flatMap((p) => {
          const next = right.find((q) => q.startLane === p.endLane)!
          expect(seen).toContain(next)
          expect(!!next.toSha).toBe(second.includes(p.startLane))
          if (second.length) sampled.push(sampledRoute(p, next))
          if (next.toSha) {
            compactRoute(p, next, true)
            return []
          }
          return [compactRoute(p, next, second.length > 0)]
        })
        const arrivals = fans.map((p) => compactRoute(p))
        // Include fan vs. fan and fan vs. survivor crossings. A change in
        // endpoint order requires exactly one crossing, not a second bend.
        for (const [i, a] of sampled.entries()) {
          for (const b of sampled.slice(i + 1)) {
            const h = Math.min(a.height, b.height)
            let previous = a.x - b.x,
              count = 0
            for (let k = 1; k <= 96; k++) {
              const gap = a.at((h * k) / 96) - b.at((h * k) / 96)
              if (Math.abs(gap) < 1e-8) continue
              if (previous * gap < 0) count++
              previous = gap
            }
            expect(count).toBe((a.x - b.x) * (a.at(h) - b.at(h)) < 0 ? 1 : 0)
          }
        }
        for (const group of [routes, arrivals]) {
          for (const [i, c] of group.entries()) {
            if (!i) continue
            const gaps = c.controls.map((x, j) => x - group[i - 1].controls[j])
            expect(c.ys).toEqual(group[i - 1].ys)
            if (gaps[3] >= 0) {
              expect(Math.min(...gaps.slice(0, 3))).toBeGreaterThan(0)
            } else {
              // A real inversion: one crossing, not a loop or a third bend.
              expect(gaps).toEqual([...gaps].sort((a, b) => b - a))
            }
          }
        }
        for (const path of [...left, ...right, ...rest]) {
          if (path.d.includes(' Q ')) continue
          expect(path.d).toBe(
            `M ${graphLaneX(path.startLane)} ${path.startY} L ${graphLaneX(path.endLane)} ${path.endY}`,
          )
        }
      }
    }
  }
})

it('paints only the exact shared lower ray last across a one-row viewport cut', () => {
  const { count, first, second } = examples[0]
  const seed = arms(count).map((name, colorLane) => ({
    sha: !colorLane || first.includes(colorLane) ? 'a' : second.includes(colorLane) ? 'b' : name,
    colorLane,
  }))
  // Two lanes lead to b. The extra parent actually joins the nearer one
  // before compaction and must follow its aligned shoulder and diagonal.
  const data = [commit('b5', 'main', 'b'), commit('a', 'b'), commit('b', 'c'), commit('c', 'd')]
  for (const ascending of [false, true]) {
    const order = <T>(list: T[]) => (ascending ? [...list].reverse() : list)
    const { rows } = layoutGitGraphWithState(order(data), ascending, true, true, seed)
    for (const height of [22, 28, 36]) {
      const buckets = graphRowPathsByRow(rows, ascending, height)
      const [merge, a, b] = order(buckets)
      const join = merge.find((p) => p.fromSha === 'b5' && p.toSha === 'b')!
      expect(join).toMatchObject({ endLane: 9, colorLane: 9 })
      const run = a.find((p) => !p.overlay && p.startLane === join.endLane)!
      const arrival = b.find((p) => !p.overlay && p.startLane === run.endLane)!
      expect(arrival).toMatchObject({ toSha: 'b', dashed: true, colorLane: join.colorLane })
      compactRoute(run, arrival, true)
      const overlays = order([run, arrival]).map((p) => ({
        ...p,
        id: `overlay:${p.id}:${join.colorLane}`,
        overlay: true,
      }))
      for (const index of [1, 2]) {
        const visible = graphVisiblePaths(buckets, index, index + 1, height, false)
        expect(visible.filter((p) => p.overlay)).toEqual(overlays)
        expect(visible.slice(-2)).toEqual(overlays)
      }
    }
  }
})

it('snaps both fans to the row midpoint, irrespective of their spans or destination column', () => {
  for (const shift of [0, 3]) {
    for (const [first, lower] of [
      [
        [2, 4],
        [5, 9],
      ],
      [
        [2, 4],
        [5, 7, 14],
      ],
      [
        [2, 4],
        [6, 7, 8, 9, 10, 11],
      ],
      [
        [4, 7, 10, 12, 13, 15],
        [9, 18],
      ],
      [
        [1, 3, 44, 56],
        [12, 54, 59],
      ],
    ]) {
      const seed = arms(60 + shift).map((key, colorLane) => {
        const lane = colorLane - shift
        return {
          sha: lane === 0 || first.includes(lane) ? 'a' : lower.includes(lane) ? 'b' : key,
          colorLane,
        }
      })
      const data = [commit('a', 'b'), commit('b', 'c')]
      for (const ascending of [false, true]) {
        const order = <T>(list: T[]) => (ascending ? [...list].reverse() : list)
        const { rows } = layoutGitGraphWithState(order(data), ascending, true, true, seed)
        for (const height of [22, 28, 36]) {
          const [a, b] = order(graphRowPathsByRow(rows, ascending, height))
          const direction = ascending ? -1 : 1
          const midpoint = ascending ? height * 2 : 0
          const upper = first.map((lane) => {
            const arrival = a.find((p) => p.startLane === lane + shift)!
            expect(arrival).toMatchObject({ toSha: 'a', dashed: true, endLane: shift })
            return compactRoute(arrival)
          })
          const bottom = lower.map((lane) => {
            const run = a.find((p) => !p.toSha && p.startLane === lane + shift)!
            const arrival = b.find((p) => p.startLane === run.endLane)!
            expect(arrival).toMatchObject({
              toSha: 'b',
              dashed: true,
              colorLane: run.colorLane,
              endLane: shift,
            })
            return compactRoute(run, arrival, true)
          })
          const shoulder = upper[0].ys.slice(0, 3)
          expect(shoulder[0]).toBe(direction * midpoint)
          expect(shoulder[1]).toBeGreaterThan(shoulder[0])
          expect(shoulder[2]).toBeGreaterThan(shoulder[1])
          for (const [i, group] of [upper, bottom].entries()) {
            for (const p of group) {
              expect(p.ys.slice(0, 3)).toEqual(shoulder)
              expect(p.ys.slice(-3)).toEqual(group[0].ys.slice(-3))
              expect(p.ys.at(-1)).toBe(direction * midpoint + (i + 0.5) * height)
            }
          }
        }
      }
    }
  }
})

it('moves a narrow parallel packet in step with the fan and lands halfway to the next commit', () => {
  for (const count of [10, 24, 64]) {
    for (const width of [2, 3]) {
      const seed = arms(count).map((name, colorLane) => ({
        sha: colorLane <= width ? 'a' : name,
        colorLane,
      }))
      for (const ascending of [false, true]) {
        const data = [commit('a', 'b'), commit('b', 'c')]
        const { rows } = layoutGitGraphWithState(
          ascending ? data.reverse() : data,
          ascending,
          false,
          true,
          seed,
        )
        for (const h of [22, 28, 36]) {
          const buckets = graphRowPathsByRow(rows, ascending, h)
          const [row, tail] = ascending ? buckets.reverse() : buckets
          const fan = row.filter((p) => p.toSha && p.startLane !== p.endLane)
          const packet = row.filter((p) => !p.toSha && p.startLane !== p.endLane)
          expect(packet).toHaveLength(count - width - 1)
          expect(fan).toHaveLength(width)
          expect(tail.every((p) => p.startLane === p.endLane && !p.d.includes(' Q '))).toBe(true)
          const first = compactRoute(packet[0], undefined, true)
          expect(first.ys[0]).toBe(compactRoute(fan[0]).ys[0])
          for (const [i, path] of packet.entries()) {
            const line = compactRoute(path, undefined, true)
            expect(line.ys).toEqual(first.ys)
            for (const [j, x] of line.controls.entries())
              expect(x).toBeCloseTo(first.controls[j] + i * GRAPH_LANE_WIDTH, 6)
          }
        }
      }
    }
  }
})

it('finishes a short transfer halfway to the next commit at a page edge or occupied lane', () => {
  const seed = ['a', 'a', 'a', 'd', 'e', 'f'].map((sha, colorLane) => ({ sha, colorLane }))
  for (const data of [[commit('a', 'b')], [commit('a', 'b'), commit('d', 'x')]]) {
    for (const ascending of [false, true]) {
      const { rows } = layoutGitGraphWithState(
        ascending ? [...data].reverse() : data,
        ascending,
        false,
        true,
        seed,
      )
      for (const height of [22, 28, 36]) {
        const paths = graphRowPathsByRow(rows, ascending, height)
        const moves = paths[ascending ? rows.length - 1 : 0].filter(
          (p) => !p.toSha && p.startLane !== p.endLane,
        )
        expect(moves).toHaveLength(3)
        moves.forEach((p) => compactRoute(p))
      }
    }
  }
})

it('carries long bundles through resident page cuts and stops at a real node or missing page', () => {
  // Three adjacent joins release a lane each, including the page boundary.
  const seed = ['a', 'a', 'b', 'c', 'e', 'f', 'g'].map((sha, colorLane) => ({ sha, colorLane }))
  const data = [commit('a', 'b'), commit('b', 'c'), commit('c', 'd')]
  const prefix = layoutGitGraphWithState(data.slice(0, 1), false, false, true, seed)
  for (const ascending of [false, true]) {
    const order = <T>(items: T[]) => (ascending ? [...items].reverse() : items)
    const page = layoutGitGraphWithState(order(data.slice(1)), ascending, false, true, prefix.lanes)
    const combined = order([...prefix.rows, ...order(page.rows)])
    const full = layoutGitGraphWithState(order(data), ascending, false, true, seed)
    for (const height of [22, 28, 36]) {
      const buckets = graphRowPathsByRow(combined, ascending, height)
      expect(buckets).toEqual(graphRowPathsByRow(full.rows, ascending, height))
      const visible = graphVisiblePaths(buckets, 1, 2, height, false)
      const run = order(visible.filter((p) => p.colorLane === 4))
      expect(run).toHaveLength(3)
      const [first, middle, last] = run.map(segment)
      expect(first.startSlope).toBe(0)
      expect(last.endSlope).toBe(0)
      for (const slope of [first.endSlope, middle.startSlope, middle.endSlope, last.startSlope]) {
        expect(slope).toBeCloseTo(-GRAPH_LANE_WIDTH / height, 3)
      }
      const cut = graphRowPathsByRow(prefix.rows, false, height)[0].find((p) => p.colorLane === 4)!
      expect(segment(cut).endSlope).toBe(0)
    }
  }
})

// Continuation after the 36 tips: all four nodes both collect paths and
// emit real side parents. A shifted copy exercises a non-baseline junction.
it('draws alternating merges and splits as bounded straight diagonals with shared corners', () => {
  const joins = [
    [0, 4, 8, 13, 20, 25, 31],
    [1, 6, 11, 15, 23, 33],
    [2, 9, 12, 19, 27, 34],
    [3, 7, 16, 24, 29, 35],
  ]
  const data = [
    commit('31', '30', '2', '5', '11', '17', '26'),
    commit('30', '29', '6', '10', '19'),
    commit('29', '28', '7', '12', '16', '25'),
    commit('28', '1', '3', '9', '20', '22'),
  ]
  for (const shift of [0, GRAPH_MAX_LANES - 36]) {
    const seed = arms(36 + shift).map((key, colorLane) => {
      const i = colorLane - shift
      const join = joins.findIndex((group) => group.includes(i))
      const sha = i < 0 ? key : join >= 0 ? String(31 - join) : String(2 + ((7 * i) % 26))
      return { sha, colorLane }
    })
    for (const ascending of [false, true]) {
      const order = <T>(list: T[]) => (ascending ? [...list].reverse() : list)
      const state = layoutGitGraphWithState(order(data), ascending, false, true, seed)
      expect(state.truncated).toBe(false)
      for (const height of [22, 28, 36]) {
        const buckets = order(graphRowPathsByRow(state.rows, ascending, height))
        for (const [i, paths] of buckets.entries()) {
          const base = paths.filter((p) => !p.overlay)
          expect(base.filter((p) => p.fromSha).map((p) => p.toSha)).toEqual(data[i].parents)
          for (const p of paths.filter((p) => p.overlay)) {
            const path = base.find((b) => p.id === `overlay:${b.id}:${p.colorLane}`)
            expect(p.d).toBe(path?.d)
          }
          const corners = new Set<number>()
          for (const p of base) {
            const values = p.d
              .split(' ')
              .filter((v) => !/^[MLQ]$/.test(v))
              .map(Number)
            expect(values.every(Number.isFinite)).toBe(true)
            const xs = values.filter((_, j) => j % 2 === 0)
            const ys = values.filter((_, j) => j % 2 === 1)
            expect([xs[0], ys[0]]).toEqual([graphLaneX(p.startLane), p.startY])
            expect([xs.at(-1), ys.at(-1)]).toEqual([graphLaneX(p.endLane), p.endY])
            expect(ys).toEqual(order([...ys].sort((a, b) => a - b)))
            expect(xs).toEqual([...xs].sort((a, b) => (a - b) * (p.endLane - p.startLane)))
            if (!p.fromSha && !p.toSha) {
              const pivot = graphLaneX(shift)
              expect(xs.every((x) => x < pivot) || xs.every((x) => x > pivot)).toBe(true)
            }
            if (p.startLane === p.endLane) continue
            const shape = p.d.replace(/[ .\d-]/g, '')
            if (!p.fromSha && !p.toSha && shape === 'ML') continue
            expect(shape).toBe('MQLQ')
            corners.add(Math.round(Math.abs(ys[1] - ys[0]) * 1000))
            expect(Math.abs(ys[3] - ys[2])).toBeGreaterThan(Math.abs(p.endY - p.startY) / 2)
          }
          expect(corners.size).toBe(1)
        }
      }
    }
  }
})

it('does not stop or bend an equal-speed through line at consecutive mixed junctions', () => {
  const seed = ['a', 'a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'f', 'g'].map(
    (sha, colorLane) => ({ sha, colorLane }),
  )
  const data = ['a', 'b', 'c', 'd'].map((key, i) => commit(key, 'bcdz'[i], 'e'))
  for (const ascending of [false, true]) {
    const order = <T>(list: T[]) => (ascending ? [...list].reverse() : list)
    const { rows } = layoutGitGraphWithState(order(data), ascending, false, true, seed)
    for (const height of [22, 28, 36]) {
      const buckets = order(graphRowPathsByRow(rows, ascending, height))
      for (const paths of buckets.slice(1, -1)) {
        const p = paths.find((path) => !path.overlay && path.colorLane === 10)!
        expect(p.startLane - p.endLane).toBe(2)
        expect(p.d).toBe(
          `M ${graphLaneX(p.startLane)} ${p.startY} L ${graphLaneX(p.endLane)} ${p.endY}`,
        )
      }
    }
  }
})

it('rejects the entire joined profile when a track in the right bundle loses its match', () => {
  const { first, second } = examples[0]
  const seed = arms(20).map((name, colorLane) => ({
    sha: !colorLane || first.includes(colorLane) ? 'a' : second.includes(colorLane) ? 'b' : name,
    colorLane,
  }))
  const { rows } = layoutGitGraphWithState(
    [commit('a', 'b'), commit('b', 'c')],
    false,
    false,
    true,
    seed,
  )
  const unmatched = rows[1].edges.find((edge) => edge.from === 10)!
  unmatched.colorLane = 31
  for (const height of [22, 28, 36]) {
    const [firstRow, next] = graphRowPathsByRow(rows, false, height)
    expect(firstRow.every((p) => p.d.split(' C ').length <= 2)).toBe(true)
    for (const path of firstRow.filter((p) => !p.toSha && p.endLane >= 7)) {
      const shape = segment(path)
      const target = next.find((p) => p.startLane === path.endLane)!
      expect(shape.ratio).toBeCloseTo(shape.lastRatio, 8)
      expect(shape.endSlope).toBeCloseTo(
        path.endLane === 10 ? 0 : (-2.5 * GRAPH_LANE_WIDTH) / height,
        3,
      )
      expect(shape.endSlope).toBeCloseTo(segment(target).startSlope, 3)
    }
  }
})
