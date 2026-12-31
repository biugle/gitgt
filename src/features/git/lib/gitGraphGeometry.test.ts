import { expect, it } from 'vitest'
import {
  GRAPH_LANE_WIDTH,
  GRAPH_MAX_LANES,
  graphLaneX,
  graphRowPathsByRow,
  graphVisiblePaths,
  layoutGitGraphWithState,
  type GraphLayoutRow,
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

function interiorRowPaths(row: GraphLayoutRow, ascending: boolean, height: number) {
  const width = Math.max(row.width, row.lane + 1)
  const idleRow = (sha: string): GraphLayoutRow => ({
    commit: commit(sha),
    lane: 0,
    colorLane: 0,
    incoming: false,
    incomingEdges: [],
    edges: Array.from({ length: width }, (_, lane) => ({
      from: lane,
      to: lane,
      colorLane: lane,
      dashed: false,
      ...(lane === 0 ? { fromNode: true, toSha: `${sha}-parent` } : {}),
    })),
    width,
  })
  return graphRowPathsByRow([idleRow('previous'), row, idleRow('next')], ascending, height)[1]
}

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
  const tokens = d.match(/[MLQC]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  if (tokens.shift() !== 'M') throw new Error('Broken start: ' + d)
  const x0 = Number(tokens.shift())
  const y0 = Number(tokens.shift())
  const segments: {
    command: 'L' | 'Q' | 'C'
    start: { x: number; y: number }
    controls: { x: number; y: number }[]
    end: { x: number; y: number }
  }[] = []
  let current = { x: x0, y: y0 }
  while (tokens.length) {
    const command = tokens.shift()
    if (command !== 'L' && command !== 'Q' && command !== 'C') throw new Error('Broken path: ' + d)
    const count = command === 'L' ? 2 : command === 'Q' ? 4 : 6
    const points = Array.from({ length: count }, () => Number(tokens.shift()))
    const controls =
      command === 'L'
        ? []
        : command === 'Q'
          ? [{ x: points[0], y: points[1] }]
          : [
              { x: points[0], y: points[1] },
              { x: points[2], y: points[3] },
            ]
    const end = { x: points.at(-2)!, y: points.at(-1)! }
    segments.push({ command, start: current, controls, end })
    current = end
  }
  const first = segments[0]
  const last = segments.at(-1)
  const start = graphLaneX(startLane)
  const end = graphLaneX(endLane)
  if (!first || !last || x0 !== start || current.x !== end || y0 !== startY || current.y !== endY)
    throw new Error('Broken endpoint: ' + d)
  const firstControl = first.controls[0] ?? first.end
  const lastControl = last.controls.at(-1) ?? last.start
  const height = endY - startY
  const ratio = (firstControl.y - startY) / height
  const lastRatio = (endY - lastControl.y) / height
  const startSlope = (firstControl.x - start) / Math.abs(firstControl.y - startY)
  const endSlope = (end - lastControl.x) / Math.abs(endY - lastControl.y)
  if (
    first.command === 'C' &&
    last.command === 'C' &&
    !(ratio > 0 && lastRatio > 0 && ratio + lastRatio < 1)
  )
    throw new Error('Non-monotone controls: ' + d)
  return {
    ratio,
    lastRatio,
    startCurvature: 0,
    endCurvature: 0,
    controls: [start, firstControl.x, lastControl.x, end],
    startSlope,
    endSlope,
    x(t: number) {
      if (segments.length === 1 && first.command === 'C') {
        const [firstControl, secondControl] = first.controls
        const inverse = 1 - t
        return (
          inverse ** 3 * x0 +
          3 * inverse ** 2 * t * firstControl.x +
          3 * inverse * t ** 2 * secondControl.x +
          t ** 3 * end
        )
      }
      return graphPathXAtY({ d, startY, endY } as GraphLinePath, startY + height * t)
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
        const aligned = compact.every((path) => path.d.replace(/[ .\d-]/g, '') === 'MQLQL')
        if (aligned) {
          const horizon = compactRoute(enter[0]).ys
          for (const path of enter) expect(compactRoute(path).ys).toEqual(horizon)
          for (const path of compact)
            expect(compactRoute(path, undefined, true).ys).toEqual(horizon)
          for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) {
            const xs = compact.map((p) => graphPathXAtY(p, p.startY + (p.endY - p.startY) * t))
            expect(xs.every((x, i) => !i || x > xs[i - 1])).toBe(true)
          }
        }
        for (const bundle of aligned ? [leave] : [compact, enter, leave]) {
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

it('compacts a wide packet by the node horizon while preserving lane order and endpoints', () => {
  const branches = arms(24)
  const data = [
    commit('start', ...branches),
    ...branches.slice(0, 9).map((sha) => commit(sha, 'pivot')),
    commit('pivot', 'main'),
    commit('main', 'root'),
    commit('root'),
  ]
  for (const ascending of [false, true]) {
    const { rows } = layoutGitGraphWithState(
      ascending ? [...data].reverse() : data,
      ascending,
      false,
    )
    for (const height of [22, 28, 36]) {
      const pivotIndex = rows.findIndex((row) => row.commit.sha === 'pivot')
      const shifts = graphRowPathsByRow(rows, ascending, height)[pivotIndex].filter((p) =>
        p.id.startsWith('through:'),
      )
      expect(shifts).toHaveLength(15)
      expect(
        shifts.every((p) => p.startLane - p.endLane === 8 && p.colorLane === p.startLane),
      ).toBe(true)
      expect(shifts.map((path) => path.d.replace(/[ .\d-]/g, ''))).toEqual(Array(15).fill('MQLQL'))
      const sign = Math.sign(shifts[0].endY - shifts[0].startY)
      let minimumPerpendicularGap = Infinity
      for (let step = 1; step < 100; step++) {
        const y = shifts[0].startY + (sign * height * step) / 100
        const delta = height / 10_000
        for (let i = 1; i < shifts.length; i++) {
          const left = shifts[i - 1]
          const right = shifts[i]
          const slope =
            ((graphPathXAtY(right, y + sign * delta) - graphPathXAtY(right, y - sign * delta)) /
              (2 * delta) +
              (graphPathXAtY(left, y + sign * delta) - graphPathXAtY(left, y - sign * delta)) /
                (2 * delta)) /
            2
          const gap = graphPathXAtY(right, y) - graphPathXAtY(left, y)
          minimumPerpendicularGap = Math.min(minimumPerpendicularGap, gap / Math.hypot(1, slope))
        }
      }
      // Dense bundles deliberately share the fan's short half-row. Colored
      // strokes may overlap; their centerlines must remain ordered and each
      // track must already be vertical on the node's horizontal line.
      expect(minimumPerpendicularGap).toBeGreaterThan(0)
      for (const path of shifts) {
        const center = (path.startY + path.endY) / 2
        for (const progress of [0.5, 0.75, 1])
          expect(graphPathXAtY(path, path.startY + sign * height * progress)).toBeCloseTo(
            graphLaneX(path.endLane),
            4,
          )
        expect(compactRoute(path, undefined, true).ys.at(-1)).toBe(sign * center)
      }
    }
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

it('keeps dirty HEAD at lane zero and truncates excess side-parent paths', () => {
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
    expect(rows.find((row) => row.commit.sha === '*')?.lane).toBe(0)
    expect(rows.find((row) => row.commit.sha === 'head')).toMatchObject({ lane: 0 })
    expect(rows.find((row) => row.commit.sha === 'head')?.nodeOmitted).toBeUndefined()
    expect(rows.find((row) => row.commit.sha === 'tip')?.lane).toBe(1)
    for (const height of [22, 28, 36]) {
      const paths = graphRowPathsByRow(rows, false, height)
      expect(paths[0][0]).toMatchObject({
        id: 'edge:*:0',
        working: true,
        startLane: 0,
        endLane: 0,
        toSha: 'head',
      })
      expect(
        paths
          .flat()
          .every((path) => path.startLane < GRAPH_MAX_LANES && path.endLane < GRAPH_MAX_LANES),
      ).toBe(true)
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
  } else {
    const compact = first.d.replace(/[ .\d-]/g, '') === 'MQLQL'
    expect(first.d.replace(/[ .\d-]/g, '')).toBe(
      compact ? 'MQLQL' : fan || aligned ? 'MQLQ' : 'MLQLQ',
    )
    if (compact) expect(a.splice(-2)).toEqual([end, first.endY])
  }
  if (!fan && !aligned) expect(a.splice(0, 2)).toEqual([begin, first.startY])
  const [x, y, c1, u, p, v, q, w, c2, z, x2, y2] = a
  expect([x, c1, c2, x2]).toEqual([begin, begin, end, end])
  expect(y).toBeCloseTo(fan || aligned ? first.startY : (first.startY + first.endY) / 2, 6)
  expect(y2).toBe(
    last
      ? last.toSha
        ? last.endY
        : (last.startY + last.endY) / 2
      : first.d.endsWith(` L ${end} ${first.endY}`)
        ? (first.startY + first.endY) / 2
        : first.endY,
  )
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

function graphPathXAtY(path: GraphLinePath, targetY: number) {
  const tokens = path.d.match(/[MLQC]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  let index = 0
  if (tokens[index++] !== 'M') throw new Error(`Invalid graph path: ${path.d}`)
  let x = Number(tokens[index++])
  let y = Number(tokens[index++])
  while (index < tokens.length) {
    const command = tokens[index++]
    const control = command === 'Q' ? 1 : command === 'C' ? 2 : 0
    const points = Array.from({ length: control * 2 + 2 }, () => Number(tokens[index++]))
    const endX = points.at(-2)!
    const endY = points.at(-1)!
    if (targetY >= Math.min(y, endY) && targetY <= Math.max(y, endY)) {
      if (command === 'L') return x + ((endX - x) * (targetY - y)) / (endY - y)
      const sign = Math.sign(endY - y)
      let low = 0
      let high = 1
      for (let attempt = 0; attempt < 32; attempt++) {
        const t = (low + high) / 2
        const u = 1 - t
        const currentY =
          command === 'Q'
            ? u * u * y + 2 * u * t * points[1] + t * t * endY
            : u ** 3 * y + 3 * u * u * t * points[1] + 3 * u * t * t * points[3] + t ** 3 * endY
        if (sign * (currentY - targetY) < 0) low = t
        else high = t
      }
      const t = (low + high) / 2
      const u = 1 - t
      return command === 'Q'
        ? u * u * x + 2 * u * t * points[0] + t * t * endX
        : u ** 3 * x + 3 * u * u * t * points[0] + 3 * u * t * t * points[2] + t ** 3 * endX
    }
    x = endX
    y = endY
  }
  throw new RangeError(`Y is outside graph path: ${path.d}`)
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
          return [second.length ? compactRoute(p, next, true) : compactRoute(p, undefined, true)]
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
          if (
            path.d.includes(' Q ') ||
            (!second.length && path.d.includes(' C ') && path.id.startsWith('through:'))
          )
            continue
          expect(path.d).toBe(
            `M ${graphLaneX(path.startLane)} ${path.startY} L ${graphLaneX(path.endLane)} ${path.endY}`,
          )
        }
      }
    }
  }
})

it('keeps separated second joins vertical until the first dot when the shorter route has clearance', () => {
  const seed = ['a', 'a', 'a', 'b', 'b', 'z', 'x', 'y'].map((sha, colorLane) => ({
    sha,
    colorLane,
  }))
  const commits = [commit('a', 'b'), commit('b', 'c'), commit('c', 'd')]
  for (const asc of [false, true]) {
    const rows = layoutGitGraphWithState(
      asc ? [...commits].reverse() : commits,
      asc,
      false,
      true,
      seed,
    ).rows
    for (const height of [22, 28, 36]) {
      const paths = graphRowPathsByRow(rows, asc, height)[asc ? 2 : 0].filter(
        (p) => p.id.startsWith('through:') && p.endLane !== p.startLane,
      )
      expect(paths.length).toBeGreaterThan(1)
      for (const path of paths) {
        const mid = (path.startY + path.endY) / 2
        expect(graphPathXAtY(path, mid)).toBeCloseTo(graphLaneX(path.startLane), 3)
        expect(graphPathXAtY(path, path.endY)).toBeLessThan(graphLaneX(path.startLane))
      }
    }
  }
})

it('draws one diagonal through two staggered joins without bending at the shared lane', () => {
  for (const offset of [0, 2, 7]) {
    const seed = [...arms(offset), 'left', 'right', 'left', 'right'].map((sha, colorLane) => ({
      sha,
      colorLane,
    }))
    for (const ascending of [false, true]) {
      const order = <T>(items: T[]) => (ascending ? [...items].reverse() : items)
      const data = order([commit('left', 'base'), commit('right', 'base')])
      const { rows } = layoutGitGraphWithState(data, ascending, false, true, seed)
      const [a, b] = order(rows)
      expect([a.lane, b.lane]).toEqual([offset, offset + 1])
      const color = offset + 3
      const outer = (bucket: GraphLinePath[]) => bucket.find((p) => p.colorLane === color)!
      for (const height of [22, 28, 36]) {
        const [first, last] = order(graphRowPathsByRow(rows, ascending, height)).map(outer)
        expect(first).toMatchObject({ startLane: color, endLane: color - 1 })
        expect(last).toMatchObject({ startLane: color - 1, endLane: color - 2, toSha: 'right' })
        compactRoute(first, last)
        // A window cut or a different route in the same lane is not a continuation.
        const mismatch = { ...b, incomingEdges: [{ ...b.incomingEdges[0], colorLane: color + 1 }] }
        for (const slice of [[a], [a, mismatch]]) {
          const [bucket] = order(graphRowPathsByRow(order(slice), ascending, height))
          expect(segment(outer(bucket)).endSlope).toBe(0)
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

it('moves a narrow parallel packet in step with both fan shoulder horizons', () => {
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
          expect(first.ys.at(-1)).toBe(compactRoute(fan[0]).ys.at(-1))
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

it('finishes a short transfer within a half-row at a page edge or a continuing node', () => {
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
        moves.forEach((p) => compactRoute(p, undefined, data.length > 1))
      }
    }
  }
})

it('straightens clear multi-lane fan-ins and preserves curves across through-lane corridors', () => {
  const fanRow: GraphLayoutRow = {
    commit: commit('base', 'root'),
    lane: 0,
    colorLane: 0,
    incoming: true,
    incomingEdges: [1, 2, 3].map((from) => ({
      from,
      to: 0,
      colorLane: from,
      dashed: false,
      toNode: true,
    })),
    edges: [{ from: 0, to: 0, colorLane: 0, dashed: false, fromNode: true, toSha: 'root' }],
    width: 4,
  }

  for (const ascending of [false, true]) {
    for (const height of [22, 28, 36]) {
      const paths = interiorRowPaths(fanRow, ascending, height)
      const fan = paths.filter(
        (path) => path.id.startsWith('incoming:base:') && path.startLane !== path.endLane,
      )
      expect(fan).toHaveLength(3)
      expect(fan.map((path) => path.d.replace(/[ .\d-]/g, ''))).toEqual(Array(3).fill('MQLQ'))
      expect(fan.every((path) => path.toSha === 'base' && path.endLane === 0)).toBe(true)

      const radii = fan.map((path) => {
        const points = path.d.match(/-?(?:\d+\.?\d*|\.\d+)/g)!.map(Number)
        const [startX, startY, firstControlX, , , firstEndY, , secondEndY, secondControlX, , endX] =
          points
        const startRadius = Math.abs(firstEndY - startY) / 2
        const endRadius = Math.abs(secondEndY - points[11]) / 2
        expect(firstControlX).toBe(startX)
        expect(secondControlX).toBe(endX)
        expect(Math.abs(secondEndY - firstEndY)).toBeGreaterThan(0)
        return [startRadius, endRadius]
      })
      expect(new Set(radii.flat()).size).toBe(1)

      const startY = fan[0].startY
      const endY = fan[0].endY
      for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.9]) {
        const x = fan.map((path) => graphPathXAtY(path, startY + (endY - startY) * progress))
        expect(x).toEqual([...x].sort((a, b) => a - b))
        expect(new Set(x).size).toBe(x.length)
      }

      // A page edge has no known approach tangent, so keep its current curve.
      const pageEdgeFan = graphRowPathsByRow([fanRow], ascending, height)[0].filter(
        (path) => path.id.startsWith('incoming:base:') && path.startLane !== path.endLane,
      )
      expect(pageEdgeFan.every((path) => path.d.includes(' C '))).toBe(true)
    }
  }

  // Stress the same side-parent clearance pattern at two fan widths; the real
  // 50a0cd18 and 03ea4999 rows are asserted separately below.
  for (const branchCount of [6, 9]) {
    const history = [
      ...arms(branchCount).map((sha) => commit(sha, 'base')),
      commit('merge', 'outside', 'base'),
      commit('base', 'root'),
      commit('root'),
    ]
    const { rows, truncated } = layoutGitGraphWithState(history, false, false)
    expect(truncated).toBe(false)
    const baseIndex = rows.findIndex((row) => row.commit.sha === 'base')
    const base = rows[baseIndex]
    expect(base.incomingEdges).toHaveLength(branchCount - 1)
    expect(base.edges.filter((edge) => !edge.fromNode).map(({ from, to }) => [from, to])).toEqual([
      [branchCount, 1],
    ])

    for (const height of [22, 28, 36]) {
      const paths = graphRowPathsByRow(rows, false, height)[baseIndex]
      const fan = paths.filter(
        (path) => path.id.startsWith('incoming:base:') && path.startLane !== path.endLane,
      )
      expect(fan).toHaveLength(branchCount - 1)
      expect(fan.map((path) => path.startLane)).toEqual(
        Array.from({ length: branchCount - 1 }, (_, index) => index + 1),
      )
      expect(fan.every((path) => path.toSha === 'base' && path.endLane === 0)).toBe(true)
      expect(fan.every((path) => path.d.replace(/[ .\d-]/g, '') === 'MQLQ')).toBe(true)
      const through = paths.find(
        (path) =>
          path.id.startsWith(`through:base:${branchCount}:`) && path.startLane === branchCount,
      )!
      expect(through.endLane).toBe(1)
      for (const progress of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const y = fan[0].startY + (fan[0].endY - fan[0].startY) * progress
        const fanRightEdge = Math.max(...fan.map((path) => graphPathXAtY(path, y)))
        expect(graphPathXAtY(through, y)).toBeGreaterThan(fanRightEdge)
      }
    }
  }

  const obstructed: GraphLayoutRow = {
    ...fanRow,
    incomingEdges: [2, 3].map((from) => ({
      from,
      to: 0,
      colorLane: from,
      dashed: false,
      toNode: true,
    })),
    edges: [fanRow.edges[0], { from: 1, to: 1, colorLane: 4, dashed: false }],
  }
  for (const ascending of [false, true]) {
    for (const height of [22, 28, 36]) {
      const fan = interiorRowPaths(obstructed, ascending, height).filter(
        (path) => path.id.startsWith('incoming:base:') && path.startLane !== path.endLane,
      )
      expect(fan).toHaveLength(2)
      expect(fan.every((path) => path.d.includes(' C '))).toBe(true)
    }
  }
})

it('uses straight spans for isolated compaction and retains curves across the commit node', () => {
  const isolatedRow = {
    commit: commit('merge', 'base'),
    lane: 0,
    colorLane: 0,
    incoming: false,
    incomingEdges: [],
    edges: [
      { from: 0, to: 0, colorLane: 0, dashed: false, fromNode: true, toSha: 'base' },
      { from: 4, to: 2, colorLane: 2, dashed: false },
      { from: 5, to: 3, colorLane: 3, dashed: false },
      { from: 6, to: 4, colorLane: 4, dashed: false },
    ],
    width: 7,
  }

  for (const ascending of [false, true]) {
    for (const height of [22, 28, 36]) {
      const paths = interiorRowPaths(isolatedRow, ascending, height)
      const through = paths.filter(
        (path) => path.id.startsWith('through:') && path.startLane !== path.endLane,
      )
      expect(through).toHaveLength(3)
      expect(through.every((path) => path.d.replace(/[ .\d-]/g, '') === 'MQLQ')).toBe(true)

      const routes = through.map((path) => sampledRoute(path))
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        for (let i = 1; i < routes.length; i++) {
          expect(routes[i].at(progress * height)).toBeGreaterThan(
            routes[i - 1].at(progress * height),
          )
        }
      }
    }
  }

  const isolatedSingle = { ...isolatedRow, edges: [isolatedRow.edges[0], isolatedRow.edges[1]] }
  for (const ascending of [false, true]) {
    for (const height of [22, 28, 36]) {
      const path = interiorRowPaths(isolatedSingle, ascending, height).find((item) =>
        item.id.startsWith('through:'),
      )
      expect(path?.d.replace(/[ .\d-]/g, '')).toBe('MQLQ')
    }
  }

  const fanningRow = {
    ...isolatedRow,
    commit: commit('merge', 'base', 'side'),
    edges: [
      isolatedRow.edges[0],
      { from: 0, to: 1, colorLane: 1, dashed: false, fromNode: true, toSha: 'side' },
      ...isolatedRow.edges.slice(1),
    ],
  }
  expect(
    graphRowPathsByRow([fanningRow], false, 28)[0]
      .filter((path) => path.id.startsWith('through:'))
      .every((path) => path.d.includes(' C ')),
  ).toBe(true)

  const nodeCrossingRow = {
    commit: commit('node', 'parent'),
    lane: 2,
    colorLane: 0,
    incoming: false,
    incomingEdges: [],
    edges: [
      { from: 0, to: 0, colorLane: 0, dashed: false, fromNode: true, toSha: 'parent' },
      { from: 4, to: 1, colorLane: 1, dashed: false },
    ],
    width: 5,
  }
  const crossing = graphRowPathsByRow([nodeCrossingRow], false, 28)[0].find((path) =>
    path.id.startsWith('through:'),
  )
  expect(crossing?.d).toContain(' C ')
  expect(crossing?.d).not.toContain(' Q ')
})

it('compresses equal narrow packets beside a fan while retaining ordered spacing', () => {
  const safe = {
    commit: commit('merge', 'base'),
    lane: 0,
    colorLane: 0,
    incoming: false,
    incomingEdges: [{ from: 4, to: 0, colorLane: 4, dashed: false, toNode: true }],
    edges: [
      { from: 0, to: 0, colorLane: 0, dashed: false, fromNode: true, toSha: 'base' },
      { from: 5, to: 4, colorLane: 4, dashed: false },
      { from: 6, to: 5, colorLane: 5, dashed: false },
    ],
    width: 7,
  }
  const unconfirmed = {
    ...safe,
    edges: [
      safe.edges[0],
      { from: 5, to: 4, colorLane: 7, dashed: false },
      { from: 6, to: 5, colorLane: 8, dashed: false },
    ],
  }

  for (const ascending of [false, true]) {
    for (const height of [22, 28, 36]) {
      const paths = interiorRowPaths(safe, ascending, height)
      const fan = paths.find((path) => path.id.startsWith('incoming:'))!
      const safePaths = paths.filter((path) => path.id.startsWith('through:'))
      expect(safePaths).toHaveLength(2)
      const shoulderY = (path: GraphLinePath) =>
        path.d
          .split(' ')
          .filter((t) => !/^[MCQL]$/.test(t))
          .map(Number)
          .filter((_, i) => i % 2)
      expect(shoulderY(safePaths[0])).toEqual(shoulderY(safePaths[1]))
      for (const path of safePaths) {
        expect(compactRoute(path, undefined, true).ys).toEqual(compactRoute(fan).ys)
        const center = (path.startY + path.endY) / 2
        expect(graphPathXAtY(path, center)).toBeCloseTo(graphLaneX(path.endLane), 3)
      }

      const routes = safePaths.map((path) => ({
        at: (dy: number) => graphPathXAtY(path, path.startY + (ascending ? -dy : dy)),
      }))
      for (let step = 1; step < 100; step++) {
        const y = (height * step) / 100
        const gap = routes[1].at(y) - routes[0].at(y)
        expect(gap).toBeCloseTo(11, 4)
        const delta = height / 10_000
        const slope = (routes[1].at(y + delta) - routes[1].at(y - delta)) / (2 * delta)
        expect(gap / Math.hypot(1, slope)).toBeGreaterThan(2)
      }

      const unconfirmedPaths = interiorRowPaths(unconfirmed, ascending, height).filter((path) =>
        path.id.startsWith('through:'),
      )
      expect(unconfirmedPaths).toHaveLength(2)
      expect(unconfirmedPaths.every((path) => path.d.includes(' C '))).toBe(true)
    }
  }
})

it('uses one clear shoulder radius across the real 03ea and 50a0 fan-ins', () => {
  const viewportRow = (
    sha: string,
    parentSha: string,
    lane: number,
    colorLane: number,
    edges: [number, number, number, boolean?, string?][],
    incomingEdges: [number, number, number, boolean?][] = [],
    incoming = false,
  ): GraphLayoutRow => ({
    commit: commit(sha, parentSha),
    lane,
    colorLane,
    incoming,
    incomingEdges: incomingEdges.map(([from, to, edgeColorLane, toNode]) => ({
      from,
      to,
      colorLane: edgeColorLane,
      dashed: false,
      ...(toNode ? { toNode } : {}),
    })),
    edges: edges.map(([from, to, edgeColorLane, fromNode, toSha]) => ({
      from,
      to,
      colorLane: edgeColorLane,
      dashed: false,
      ...(fromNode ? { fromNode, toSha } : {}),
    })),
    width: Math.max(
      1,
      ...edges.map(([from]) => from + 1),
      ...incomingEdges.map(([from]) => from + 1),
    ),
  })
  const fixtures = [
    {
      rows: [
        viewportRow(
          '62903660e063f0ce63e18407e8ebfd797f7b55e8',
          'be4165f8fe07b87efd1f55dd7e27ab88f95fdd29',
          8,
          9,
          [
            [1, 1, 1],
            [2, 2, 2],
            [3, 3, 4],
            [4, 4, 5],
            [5, 5, 6],
            [6, 6, 7],
            [7, 7, 8],
            [9, 9, 11],
            [10, 10, 12],
            [11, 11, 13],
            [12, 12, 14],
            [13, 13, 15],
            [14, 14, 16],
            [15, 15, 3],
            [16, 16, 10],
            [17, 17, 17],
            [18, 18, 18],
            [19, 19, 19],
            [20, 20, 20],
            [21, 21, 21],
            [8, 8, 9, true, 'be4165f8fe07b87efd1f55dd7e27ab88f95fdd29'],
          ],
          [],
          true,
        ),
        viewportRow(
          '03ea49999461383f69ff47ac1d2714dbd99f60aa',
          'ac0c2557244e70e3e2ea8b720262ed60f308aaba',
          1,
          1,
          [
            [3, 2, 4],
            [4, 3, 5],
            [5, 4, 6],
            [7, 5, 8],
            [8, 6, 9],
            [11, 7, 13],
            [12, 8, 14],
            [13, 9, 15],
            [16, 10, 10],
            [17, 11, 17],
            [18, 12, 18],
            [20, 13, 20],
            [21, 14, 21],
            [1, 1, 1, true, 'ac0c2557244e70e3e2ea8b720262ed60f308aaba'],
          ],
          [
            [2, 1, 2, true],
            [6, 1, 7, true],
            [9, 1, 11, true],
            [10, 1, 12, true],
            [14, 1, 16, true],
            [15, 1, 3, true],
            [19, 1, 19, true],
          ],
          true,
        ),
        viewportRow(
          '2d55f57c426cd68665ce9b7698476b0ca88a5e41',
          'f3fee51ef8112aee816810099ab411706a095be5',
          15,
          2,
          [
            [1, 1, 1],
            [2, 2, 4],
            [3, 3, 5],
            [4, 4, 6],
            [5, 5, 8],
            [6, 6, 9],
            [7, 7, 13],
            [8, 8, 14],
            [9, 9, 15],
            [10, 10, 10],
            [11, 11, 17],
            [12, 12, 18],
            [13, 13, 20],
            [14, 14, 21],
            [15, 15, 2, true, 'f3fee51ef8112aee816810099ab411706a095be5'],
          ],
        ),
      ],
      compact: true,
      incomingLanes: [2, 6, 9, 10, 14, 15, 19],
      incomingColors: [2, 7, 11, 12, 16, 3, 19],
      straightThrough: [3, 4, 5, 7, 8, 11, 12, 13, 16, 17, 18, 20, 21],
    },
    {
      rows: [
        viewportRow(
          '509a334db22e06340613ef454984b0d30c519359',
          '83eeb5704f72189d05599a00ea7e05ed5a58ddcb',
          15,
          7,
          [
            [0, 0, 0],
            [1, 1, 1],
            [2, 2, 4],
            [3, 3, 5],
            [4, 4, 6],
            [5, 5, 8],
            [6, 6, 9],
            [7, 7, 13],
            [8, 8, 14],
            [9, 9, 15],
            [10, 10, 10],
            [11, 11, 17],
            [12, 12, 20],
            [13, 13, 2],
            [14, 14, 3],
            [16, 16, 11],
            [17, 17, 18],
            [18, 18, 19],
            [19, 19, 21],
            [20, 20, 22],
            [21, 21, 12],
            [15, 15, 7, true, '83eeb5704f72189d05599a00ea7e05ed5a58ddcb'],
          ],
          [],
          true,
        ),
        viewportRow(
          '50a0cd182b828dc800217cd8e293e58decd93a6a',
          'd42d024c40781f0f289506d0933eefbca1a2eb68',
          0,
          0,
          [
            [2, 1, 4],
            [3, 2, 5],
            [4, 3, 6],
            [5, 4, 8],
            [6, 5, 9],
            [7, 6, 13],
            [8, 7, 14],
            [9, 8, 15],
            [10, 9, 10],
            [13, 10, 2],
            [15, 11, 7],
            [16, 12, 11],
            [17, 13, 18],
            [19, 14, 21],
            [21, 15, 12],
            [0, 0, 0, true, 'd42d024c40781f0f289506d0933eefbca1a2eb68'],
          ],
          [
            [1, 0, 1, true],
            [11, 0, 17, true],
            [12, 0, 20, true],
            [14, 0, 3, true],
            [18, 0, 19, true],
            [20, 0, 22, true],
          ],
          true,
        ),
        viewportRow(
          '1dbba491c597d51326f6948ce913e71d5f8da222',
          'd5a12d189a99dff22138d97d9ebe3a26d4410312',
          5,
          9,
          [
            [0, 0, 0],
            [1, 1, 4],
            [2, 2, 5],
            [3, 3, 6],
            [4, 4, 8],
            [6, 6, 13],
            [7, 7, 14],
            [8, 8, 15],
            [9, 9, 10],
            [10, 10, 2],
            [11, 11, 7],
            [12, 12, 11],
            [13, 13, 18],
            [14, 14, 21],
            [15, 15, 12],
            [5, 5, 9, true, 'd5a12d189a99dff22138d97d9ebe3a26d4410312'],
          ],
          [],
          true,
        ),
      ],
      compact: true,
      incomingLanes: [1, 11, 12, 14, 18, 20],
      incomingColors: [1, 17, 20, 3, 19, 22],
      straightThrough: [2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 15, 16, 17, 19, 21],
    },
  ]

  const shape = (path: GraphLinePath) => path.d.replace(/[ .\d-]/g, '')
  const route = (paths: GraphLinePath[], kind: 'incoming' | 'through', sha: string, from: number) =>
    paths.find((path) => path.id.startsWith(`${kind}:${sha}:`) && path.startLane === from)!
  const shoulderRadius = (path: GraphLinePath) =>
    Math.round(Math.abs(path.endY - path.startY) * segment(path).ratio * 1000) / 1000
  const crossingCount = (first: GraphLinePath, second: GraphLinePath) => {
    const low = Math.max(Math.min(first.startY, first.endY), Math.min(second.startY, second.endY))
    const high = Math.min(Math.max(first.startY, first.endY), Math.max(second.startY, second.endY))
    if (high - low <= 1e-6) return 0
    let previousSide = 0
    let crossings = 0
    for (let index = 1; index < 64; index++) {
      const y = low + ((high - low) * index) / 64
      const difference = graphPathXAtY(first, y) - graphPathXAtY(second, y)
      if (Math.abs(difference) < 1e-5) continue
      const side = Math.sign(difference)
      if (previousSide && side !== previousSide) crossings++
      previousSide = side
    }
    return crossings
  }

  for (const { rows, incomingLanes, incomingColors, straightThrough, compact } of fixtures) {
    const row = rows[1]
    expect(row.incomingEdges.map((edge) => edge.from)).toEqual(incomingLanes)
    expect(row.incomingEdges.map((edge) => edge.colorLane)).toEqual(incomingColors)
    for (const ascending of [false, true]) {
      const context = ascending ? [...rows].reverse() : rows
      for (const height of [22, 28, 36]) {
        const paths = graphRowPathsByRow(context, ascending, height)[1]
        const fan = incomingLanes.map((from) => route(paths, 'incoming', row.commit.sha, from))
        expect(fan.every((path) => shape(path) === 'MQLQ')).toBe(true)
        expect(new Set(fan.map(shoulderRadius)).size).toBe(1)
        // Every member uses the same shoulder clock. The radius may grow
        // toward one pixel when the fan has room, then shrinks for wide spans.
        expect(shoulderRadius(fan[0])).toBeGreaterThanOrEqual(0.5)
        expect(shoulderRadius(fan[0])).toBeLessThanOrEqual(1)
        expect(fan.map((path) => path.startLane)).toEqual(incomingLanes)
        expect(
          fan.every((path) => path.endLane === row.lane && path.toSha === row.commit.sha),
        ).toBe(true)
        const startSlopes = fan.map((path) => segment(path).startSlope)
        expect(startSlopes.every((slope) => Math.abs(slope - startSlopes[0]) <= 0.001)).toBe(true)
        for (const from of straightThrough)
          expect(shape(route(paths, 'through', row.commit.sha, from)), row.commit.sha).toBe(
            compact ? 'MQLQL' : 'MQLQ',
          )
      }
    }

    for (const ascending of [false, true]) {
      const context = ascending ? [...rows].reverse() : rows
      const paths = graphRowPathsByRow(context, ascending, 28)[1].filter((path) => !path.overlay)
      for (const [index, first] of paths.entries()) {
        if (!first.d.includes(' Q ')) continue
        for (const second of paths.slice(index + 1)) {
          const low = Math.max(
            Math.min(first.startY, first.endY),
            Math.min(second.startY, second.endY),
          )
          const high = Math.min(
            Math.max(first.startY, first.endY),
            Math.max(second.startY, second.endY),
          )
          if (high - low <= 1e-6) continue
          const inset = Math.min(0.01, (high - low) / 1000)
          const starts = graphPathXAtY(first, low + inset) - graphPathXAtY(second, low + inset)
          const ends = graphPathXAtY(first, high - inset) - graphPathXAtY(second, high - inset)
          expect(crossingCount(first, second)).toBe(starts * ends < 0 ? 1 : 0)
        }
      }
    }
  }
})

it('straightens compaction bundles only while their normal gap stays above 2 px', () => {
  const cases = [
    { height: 22, safeShift: 8, tightShift: 11 },
    { height: 28, safeShift: 11, tightShift: 14 },
    { height: 36, safeShift: 15, tightShift: 19 },
  ]
  for (const ascending of [false, true]) {
    for (const { height, safeShift, tightShift } of cases) {
      for (const { shift, straight } of [
        { shift: safeShift, straight: true },
        { shift: tightShift, straight: false },
      ]) {
        const row = {
          commit: commit('merge', 'base'),
          lane: 0,
          colorLane: 0,
          incoming: false,
          incomingEdges: [],
          edges: [
            { from: 0, to: 0, colorLane: 0, dashed: false, fromNode: true, toSha: 'base' },
            { from: shift + 3, to: 3, colorLane: 3, dashed: false },
            { from: shift + 4, to: 4, colorLane: 4, dashed: false },
          ],
          width: shift + 5,
        }
        const paths = interiorRowPaths(row, ascending, height).filter((path) =>
          path.id.startsWith('through:'),
        )
        expect(paths).toHaveLength(2)

        expect(
          paths.every((path) => path.d.replace(/[ .\d-]/g, '') === (straight ? 'MQLQ' : 'MC')),
        ).toBe(true)
        const [left, right] = paths
        let minimumPerpendicularGap = Infinity
        for (let step = 1; step < 100; step++) {
          const y = left.startY + ((right.endY - left.startY) * step) / 100
          const delta = height / 10_000
          const x0 = graphPathXAtY(left, y)
          const x1 = graphPathXAtY(right, y)
          const slope =
            (graphPathXAtY(right, y + delta) - graphPathXAtY(right, y - delta)) / (2 * delta)
          minimumPerpendicularGap = Math.min(
            minimumPerpendicularGap,
            Math.abs(x1 - x0) / Math.hypot(1, slope),
          )
          expect(x1).toBeGreaterThan(x0)
        }
        if (straight) expect(minimumPerpendicularGap).toBeGreaterThan(2)
        else expect(minimumPerpendicularGap).toBeLessThanOrEqual(2)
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
      expect(Math.abs(shape.endSlope - segment(target).startSlope)).toBeLessThanOrEqual(0.001)
    }
  }
})

it('aligns dense fan shoulders with one surviving route or an unrelated new outer tip', () => {
  for (const width of [2, 6, 12]) {
    for (const survivors of [1, 4, 8]) {
      const seed = Array.from({ length: width + survivors + 1 }, (_, colorLane) => ({
        sha: colorLane <= width ? 'merge' : `side-${colorLane}`,
        colorLane,
      }))
      for (const nextSha of ['base', 'new-outer-tip']) {
        for (const ascending of [false, true]) {
          const commits = [commit('merge', 'base'), commit(nextSha, 'root')]
          const { rows } = layoutGitGraphWithState(
            ascending ? [...commits].reverse() : commits,
            ascending,
            false,
            true,
            seed,
          )
          for (const height of [22, 28, 36]) {
            const index = rows.findIndex((row) => row.commit.sha === 'merge')
            const paths = graphRowPathsByRow(rows, ascending, height)[index]
            const fan = paths.filter(
              (path) => path.toSha === 'merge' && path.startLane !== path.endLane,
            )
            const through = paths.filter(
              (path) => path.id.startsWith('through:') && path.startLane !== path.endLane,
            )
            expect(through).toHaveLength(survivors)
            const horizon = compactRoute(fan[0]).ys
            for (const path of through) {
              const route = compactRoute(path, undefined, true)
              expect(route.ys).toEqual(horizon)
              const center = (path.startY + path.endY) / 2
              expect(graphPathXAtY(path, center)).toBeCloseTo(graphLaneX(path.endLane), 4)
            }
          }
        }
      }
    }
  }
})

it('reclaims the fan lanes for existing outer paths before departing to a new parent', () => {
  for (const width of [2, 3, 6]) {
    for (const survivors of [1, 3]) {
      // Like the lm-express-base merge, a stationary path lies between the
      // node and the arrivals. A preceding merge starts an outer survivor.
      const seed = [
        { sha: 'preceding', colorLane: 0 },
        { sha: 'join', colorLane: 1 },
        { sha: 'stationary', colorLane: 2 },
        ...Array.from({ length: width }, (_, index) => ({
          sha: 'join',
          colorLane: index + 3,
        })),
        ...Array.from({ length: survivors - 1 }, (_, index) => ({
          sha: `outer-${index}`,
          colorLane: width + 3 + index,
        })),
      ]
      const commits = [
        commit('preceding', 'previous-parent', 'last-survivor'),
        commit('join', 'first-parent', 'new-side-parent'),
        commit('stationary', 'stationary-parent', 'new-side-parent'),
        commit('new-side-parent', 'side-root'),
        commit('last-survivor', 'survivor-root'),
      ]
      for (const ascending of [false, true]) {
        const { rows, lanes } = layoutGitGraphWithState(
          ascending ? [...commits].reverse() : commits,
          ascending,
          false,
          true,
          seed,
        )
        const index = rows.findIndex((row) => row.commit.sha === 'join')
        const row = rows[index]
        const through = row.edges.filter((edge) => !edge.fromNode && edge.from !== edge.to)
        const parents = row.edges.filter((edge) => edge.fromNode)
        expect(through.map((edge) => edge.to)).toEqual(
          Array.from({ length: survivors }, (_, offset) => 3 + offset),
        )
        expect(parents.map(({ toSha, to }) => [toSha, to])).toEqual([
          ['first-parent', 1],
          ['new-side-parent', 3 + survivors],
        ])
        expect(rows.find((row) => row.commit.sha === 'new-side-parent')?.lane).toBe(3 + survivors)
        expect(rows.find((row) => row.commit.sha === 'last-survivor')?.lane).toBe(2 + survivors)
        for (const height of [22, 28, 36]) {
          const paths = graphRowPathsByRow(rows, ascending, height)[index]
          const fan = paths.filter((p) => p.toSha === 'join' && p.startLane !== p.endLane)
          const outer = paths.filter(
            (p) => p.id.startsWith('through:') && p.startLane !== p.endLane,
          )
          expect(outer).toHaveLength(survivors)
          for (const path of outer) {
            expect(compactRoute(path, undefined, true).ys).toEqual(compactRoute(fan[0]).ys)
            const centerY = (path.startY + path.endY) / 2
            expect(graphPathXAtY(path, centerY)).toBeCloseTo(graphLaneX(path.endLane), 4)
            expect(graphPathXAtY(path, (centerY + path.endY) / 2)).toBeCloseTo(
              graphLaneX(path.endLane),
              4,
            )
          }
        }
        const prefix = layoutGitGraphWithState(commits.slice(0, 2), false, false, true, seed)
        const continued = layoutGitGraphWithState(
          commits.slice(2),
          false,
          false,
          true,
          prefix.lanes,
        )
        expect(continued.lanes).toEqual(lanes)
      }
    }
  }
})

it('aligns interleaved arrivals and unequal survivor shifts on one node horizon', () => {
  const examples = [
    { count: 11, arrivals: [2, 6, 8], next: 'first-parent', depart: false },
    { count: 9, arrivals: [4, 5], next: 'track-1', depart: false },
    { count: 9, arrivals: [3, 4, 6], next: 'track-2', depart: true },
    { count: 10, arrivals: [3, 4, 5, 6, 7, 9], next: 'side-parent', depart: true },
    { count: 12, arrivals: [3, 7, 8, 9, 11], next: 'track-2', depart: true },
    { count: 7, arrivals: [4], next: 'track-1', depart: false },
    { count: 10, arrivals: [3, 7, 9], next: 'track-6', depart: false },
    { count: 13, arrivals: [4, 9, 10], next: 'track-2', depart: 'track-12' },
  ]
  for (const { count, arrivals, next, depart } of examples) {
    for (const prefix of [0, 2]) {
      const seed = [
        ...Array.from({ length: prefix }, (_, index) => ({
          sha: `prefix-${index}`,
          colorLane: index,
        })),
        ...Array.from({ length: count }, (_, index) => ({
          sha: index === 0 || arrivals.includes(index) ? 'join' : `track-${index}`,
          colorLane: prefix + index,
        })),
      ]
      const commits = [
        commit(
          'join',
          'first-parent',
          ...(depart ? [depart === true ? 'side-parent' : depart] : []),
        ),
        commit(next, 'next-parent', depart === true ? 'side-parent' : 'next-side'),
      ]
      for (const ascending of [false, true]) {
        const { rows } = layoutGitGraphWithState(
          ascending ? [...commits].reverse() : commits,
          ascending,
          false,
          true,
          seed,
        )
        const index = rows.findIndex((row) => row.commit.sha === 'join')
        if (depart === true) {
          expect(rows[index].edges.find((edge) => edge.toSha === 'side-parent')?.to).toBe(
            prefix + count - arrivals.length,
          )
        }
        if (typeof depart === 'string') {
          expect(rows[index].edges.find((edge) => edge.toSha === depart)?.to).toBe(
            prefix + count - arrivals.length - 1,
          )
        }
        for (const height of [22, 28, 36]) {
          const paths = graphRowPathsByRow(rows, ascending, height)[index]
          const fan = paths.filter((p) => p.toSha === 'join' && p.startLane !== p.endLane)
          const through = paths.filter(
            (p) => p.id.startsWith('through:') && p.startLane !== p.endLane,
          )
          expect(fan).toHaveLength(arrivals.length)
          expect(through.length).toBeGreaterThan(0)
          const reference = compactRoute(fan[0]).ys
          for (const path of fan) expect(compactRoute(path).ys).toEqual(reference)
          for (const path of through) {
            expect(compactRoute(path, undefined, true).ys).toEqual(reference)
            const centerY = (path.startY + path.endY) / 2
            expect(graphPathXAtY(path, centerY)).toBeCloseTo(graphLaneX(path.endLane), 4)
          }
          const survivors = paths.filter((p) => p.id.startsWith('through:'))
          for (const progress of [0, 0.1, 0.25, 0.4, 0.5, 0.75, 1]) {
            const xs = survivors.map((p) =>
              graphPathXAtY(p, p.startY + (p.endY - p.startY) * progress),
            )
            expect(xs.every((x, i) => i === 0 || x > xs[i - 1])).toBe(true)
          }
        }
      }
    }
  }
})

it('uses one short cubic for a clear uniform group and keeps its commit horizon', () => {
  for (const prefix of [0, 2, 7]) {
    for (const count of [1, 2, 7, 24]) {
      const seed = [
        ...Array.from({ length: prefix }, (_, index) => `prefix-${index}`),
        'join',
        'join',
        ...Array.from({ length: count }, (_, index) => `track-${index}`),
      ].map((sha, colorLane) => ({ sha, colorLane }))
      for (const depart of [false, true]) {
        const commits = [
          commit('join', 'parent', ...(depart ? [`track-${count - 1}`] : [])),
          commit('parent', 'next'),
        ]
        for (const ascending of [false, true]) {
          const { rows } = layoutGitGraphWithState(
            ascending ? [...commits].reverse() : commits,
            ascending,
            false,
            true,
            seed,
          )
          const index = ascending ? 1 : 0
          for (const height of [2, 22, 28, 36]) {
            const paths = graphRowPathsByRow(rows, ascending, height)[index]
            const group = paths
              .filter((p) => p.startLane !== p.endLane && !p.fromSha && !p.overlay)
              .sort((a, b) => a.startLane - b.startLane)
            expect(group).toHaveLength(count + 1)
            const fan = group[0]
            const curve = !depart && height > 2
            expect(fan.d.replace(/[ .\d-]/g, '')).toBe(curve ? 'MC' : 'MQLQ')
            for (const path of group.slice(1)) {
              expect(path.d.replace(/[ .\d-]/g, '')).toBe(curve ? 'MCL' : 'MQLQL')
              expect(graphPathXAtY(path, fan.endY)).toBeCloseTo(graphLaneX(path.endLane), 4)
              expect(graphPathXAtY(path, path.endY)).toBeCloseTo(graphLaneX(path.endLane), 4)
            }
            for (let step = 0; step <= 20; step++) {
              const y = fan.startY + ((fan.endY - fan.startY) * step) / 20
              const xs = group.map((path) => graphPathXAtY(path, y))
              for (let i = 1; i < xs.length; i++) {
                expect(xs[i] - xs[i - 1]).toBeCloseTo(GRAPH_LANE_WIDTH, 4)
              }
            }
          }
        }
      }
    }
  }
})
