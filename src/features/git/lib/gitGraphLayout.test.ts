import { expect, it } from 'vitest'
import {
  graphColumnWidthForLanes,
  graphEdgePath,
  graphIncomingPath,
  graphLaneX,
  graphNodeCenterY,
  GRAPH_LANE_WIDTH,
  layoutGitGraph,
} from './gitGraphLayout'
import type { GitGraphCommit } from './ipc'
const commit = (sha: string, parents: string[]): GitGraphCommit => ({
  sha,
  parents,
  author: '',
  email: '',
  subject: sha,
  time: 0,
})
it('keeps merge lanes connected and produces the same graph when date order reverses', () => {
  const commits = [
    commit('merge', ['main', 'feature']),
    commit('main', ['base']),
    commit('feature', ['base']),
    commit('base', []),
  ]
  const descending = layoutGitGraph(commits, false, false)
  expect(descending[0].edges).toHaveLength(2)
  expect(descending[2].lane).toBe(1)
  expect(descending[2].edges.some((edge) => edge.to === 0)).toBe(true)
  expect(layoutGitGraph([...commits].reverse(), true, false).reverse()).toEqual(descending)
})
it('marks unresolved ancestry in filtered history without synthesizing commits', () => {
  const rows = layoutGitGraph([commit('tip', ['hidden'])], false, true)
  expect(rows).toHaveLength(1)
  expect(rows[0].edges[0].dashed).toBe(true)
})
it('uses one compact lane grid for graph nodes, connectors and column width', () => {
  expect(GRAPH_LANE_WIDTH).toBe(12)
  expect(graphLaneX(1) - graphLaneX(0)).toBe(GRAPH_LANE_WIDTH)
  expect(graphIncomingPath(3, 28)).toContain(`M ${graphLaneX(3)} -1.5 V ${graphNodeCenterY(28)}`)
  expect(graphEdgePath({ from: 1, to: 3, fromNode: true, dashed: false }, 28)).toMatch(
    new RegExp(`^M ${graphLaneX(1)} .* ${graphLaneX(3)} `),
  )
  expect(graphColumnWidthForLanes(1)).toBe(76)
  expect(graphColumnWidthForLanes(5)).toBe(80)
  expect(graphColumnWidthForLanes(20)).toBe(240)
})
it('omits lines above new tips and below the root, retaining incoming root connections', () => {
  const rows = layoutGitGraph(
    [commit('tip', ['base']), commit('side', ['base']), commit('base', [])],
    false,
    false,
  )
  expect(rows[0].incoming).toBe(false)
  expect(rows[1].incoming).toBe(false)
  expect(rows[0].edges.every((edge) => edge.fromNode)).toBe(true)
  expect(rows[2].incoming).toBe(true)
  expect(rows[2].edges).toHaveLength(0)
})
it('connects the working node to HEAD even when another branch has a newer tip', () => {
  const rows = layoutGitGraph(
    [
      commit('*', ['head']),
      commit('newer', ['base']),
      commit('head', ['base']),
      commit('base', []),
    ],
    false,
    false,
  )
  expect(rows[0].lane).toBe(rows[2].lane)
  expect(rows[2].incoming).toBe(true)
  expect(rows[1].incoming).toBe(false)
  expect(layoutGitGraph([commit('page', ['parent'])], false, false, true)[0].incoming).toBe(true)
})

it('holds the selected HEAD first-parent history on the leftmost baseline', () => {
  const commits = [
    commit('side-tip', ['side-parent']),
    commit('head', ['mainline']),
    commit('side-parent', ['mainline']),
    commit('mainline', ['root']),
    commit('root', []),
  ]
  const newest = layoutGitGraph(commits, false, false, false, 'head')
  const lane = (sha: string) => newest.find((row) => row.commit.sha === sha)!.lane

  expect(lane('head')).toBe(0)
  expect(lane('mainline')).toBe(0)
  expect(lane('root')).toBe(0)
  expect(lane('side-tip')).toBeGreaterThan(0)
  expect(
    newest
      .find((row) => row.commit.sha === 'side-parent')!
      .edges.some((edge) => edge.fromNode && edge.from > 0 && edge.to === 0),
  ).toBe(true)

  const oldest = layoutGitGraph([...commits].reverse(), true, false, false, 'head')
  expect(new Map(oldest.map((row) => [row.commit.sha, row.lane]))).toEqual(
    new Map(newest.map((row) => [row.commit.sha, row.lane])),
  )
})

it('keeps a single-branch baseline continuous across row boundaries at every density', () => {
  const commits = [
    commit('tip', ['parent-1']),
    commit('parent-1', ['parent-2']),
    commit('parent-2', ['parent-3']),
    commit('parent-3', []),
  ]
  const rows = layoutGitGraph(commits, false, false, false, 'tip')

  expect(rows.map((row) => row.lane)).toEqual([0, 0, 0, 0])
  expect(rows.map((row) => row.incoming)).toEqual([false, true, true, true])
  for (const rowHeight of [22, 28, 36]) {
    for (const [index, row] of rows.slice(0, -1).entries()) {
      const edge = row.edges.find((item) => item.fromNode && item.from === 0 && item.to === 0)
      expect(edge).toBeDefined()
      expect(graphEdgePath(edge!, rowHeight).split(' ').at(-1)).toBe(String(rowHeight + 1.5))
      expect(graphIncomingPath(rows[index + 1].lane, rowHeight)).toContain(
        `-1.5 V ${rowHeight / 2}`,
      )
    }
  }

  const ascending = layoutGitGraph([...commits].reverse(), true, false, false, 'tip')
  expect(ascending.map((row) => row.lane)).toEqual([0, 0, 0, 0])
  expect(ascending.slice(0, -1).every((row) => row.incoming || row.edges.length > 0)).toBe(true)
})

it('keeps a side history joined to a shared ancestor without displacing the selected baseline', () => {
  const commits = [commit('side-tip', ['root']), commit('head', ['root']), commit('root', [])]
  const newest = layoutGitGraph(commits, false, false, false, 'head')
  const row = (sha: string) => newest.find((item) => item.commit.sha === sha)!

  expect(row('head').lane).toBe(0)
  expect(row('root').lane).toBe(0)
  expect(row('side-tip').lane).toBeGreaterThan(0)
  expect(row('head').edges.filter((edge) => edge.fromNode)).toContainEqual({
    from: 0,
    to: 0,
    dashed: false,
    fromNode: true,
  })
  expect(row('root').incoming).toBe(true)
  expect(row('root').incomingEdges).toEqual([{ from: 1, to: 0, dashed: false, toNode: true }])
  expect(graphEdgePath(row('root').incomingEdges[0], 28)).toBe(
    `M ${graphLaneX(1)} -1.5 C ${graphLaneX(1)} 6.25 ${graphLaneX(0)} 6.25 ${graphLaneX(0)} 14`,
  )

  const oldest = layoutGitGraph([...commits].reverse(), true, false, false, 'head')
  expect(new Map(oldest.map((item) => [item.commit.sha, item.lane]))).toEqual(
    new Map(newest.map((item) => [item.commit.sha, item.lane])),
  )
})

it('keeps newly discovered side histories to the right of active lanes instead of filling gaps', () => {
  const commits = [
    commit('head', ['main', 'short-side', 'long-side']),
    commit('short-side', []),
    commit('new-side', ['new-side-root']),
    commit('long-side', ['long-side-root']),
    commit('main', ['root']),
    commit('long-side-root', ['root']),
    commit('new-side-root', []),
    commit('root', []),
  ]

  for (const baseline of ['head', undefined]) {
    const rows = layoutGitGraph(commits, false, false, false, baseline)
    const row = (sha: string) => rows.find((item) => item.commit.sha === sha)!
    const shortSide = row('short-side')
    const longSide = row('long-side')
    const newSide = row('new-side')
    const newSideRoot = row('new-side-root')

    expect(newSide.lane).toBeGreaterThan(longSide.lane)
    expect(newSide.lane).toBeGreaterThan(shortSide.lane)
    expect(newSideRoot.lane).toBe(newSide.lane)
    expect(newSide.edges).toContainEqual({
      from: newSide.lane,
      to: newSide.lane,
      dashed: false,
      fromNode: true,
    })
  }
})

it('draws every cross-lane edge between commit points and connects each parent at its actual node', () => {
  const scenarios = [
    {
      commits: [
        commit('merge', ['main', 'feature']),
        commit('main', ['base']),
        commit('feature', ['base']),
        commit('base', []),
      ],
      baseline: 'merge',
    },
    {
      commits: [commit('side-tip', ['root']), commit('head', ['root']), commit('root', [])],
      baseline: 'head',
    },
    {
      commits: [
        commit('merge', ['main', 'topic']),
        commit('main', ['common']),
        commit('topic', ['side']),
        commit('side', ['common']),
        commit('common', ['root']),
        commit('root', []),
      ],
      baseline: 'merge',
    },
  ]

  for (const scenario of scenarios) {
    for (const ascending of [false, true]) {
      const input = ascending ? [...scenario.commits].reverse() : scenario.commits
      const rows = layoutGitGraph(input, ascending, false, false, scenario.baseline)
      const rowBySha = new Map(rows.map((row) => [row.commit.sha, row]))

      for (const row of rows) {
        const parentEdges = row.edges.filter((edge) => edge.fromNode)
        expect(parentEdges).toHaveLength(row.commit.parents.length)
        expect(row.edges.every((edge) => edge.fromNode || edge.from === edge.to)).toBe(true)
        expect(row.incomingEdges.every((edge) => edge.toNode && edge.to === row.lane)).toBe(true)

        for (const [index, edge] of parentEdges.entries()) {
          expect(edge.from).toBe(row.lane)
          const parent = rowBySha.get(row.commit.parents[index])
          if (!parent) continue
          expect(
            edge.to === parent.lane ||
              parent.incomingEdges.some(
                (incoming) => incoming.from === edge.to && incoming.to === parent.lane,
              ),
          ).toBe(true)
        }
      }
    }
  }
})

it('falls back to the first resident commit when an anchored tip is outside the bounded page', () => {
  const rows = layoutGitGraph(
    [commit('visible', ['older']), commit('older', [])],
    false,
    false,
    true,
    'not-loaded',
  )
  expect(rows[0].lane).toBe(0)
  expect(rows[0].incoming).toBe(true)
  expect(rows[1].lane).toBe(0)
})
