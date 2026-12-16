import { expect, it } from 'vitest'
import {
  graphRowPaths,
  graphRowPathsByRow,
  graphVisiblePaths,
  graphColumnWidthForLanes,
  graphLaneX,
  graphNodeCenterY,
  GRAPH_MAX_LANES,
  GRAPH_MAX_PARENTS_PER_COMMIT,
  GRAPH_LANE_WIDTH,
  layoutGitGraph,
  layoutGitGraphWithState,
  shouldConnectWorkingTreeRoute,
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
const graphCoordinateForTest = (value: number) => String(Number(value.toFixed(3)))
const graphCurveControlYsForTest = (path: { d: string }) => {
  const controls = path.d.match(/ C \d+ (-?\d+(?:\.\d+)?) \d+ (-?\d+(?:\.\d+)?)/)
  return controls ? [Number(controls[1]), Number(controls[2])] : []
}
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
  expect(descending[2].edges.some((edge) => edge.fromNode && edge.to === 1)).toBe(true)
  expect(descending[3].incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
  const mergePaths = graphRowPaths(descending, false, 28)
  expect(mergePaths.find((path) => path.id === 'edge:merge:0')?.colorLane).toBe(0)
  expect(mergePaths.find((path) => path.id === 'edge:merge:1')?.colorLane).toBe(1)
  expect(layoutGitGraph([...commits].reverse(), true, false).reverse()).toEqual(descending)
})
it('routes a merge parent into the leftmost active lane already targeting that SHA', () => {
  const rows = layoutGitGraph(
    [
      commit('side-child', ['shared']),
      commit('merge', ['first-parent', 'shared']),
      commit('first-parent', ['root']),
      commit('shared', ['root']),
      commit('root', []),
    ],
    false,
    false,
    false,
    [],
    'shared',
  )
  const merge = rows.find((row) => row.commit.sha === 'merge')!
  const paths = graphRowPaths(rows, false, 28)
  const secondaryParent = merge.edges.find((edge) => edge.fromNode && edge.to === 0)!
  const secondaryPath = paths.find((path) => path.id === 'edge:merge:1')!

  expect(merge.lane).toBe(2)
  expect(merge.width).toBe(3)
  expect(secondaryParent).toMatchObject({ from: 2, to: 0, colorLane: 0, fromNode: true })
  expect(secondaryPath).toMatchObject({
    startLane: 2,
    endLane: 0,
    colorLane: 0,
    fromSha: 'merge',
    toSha: 'shared',
  })
  expect(secondaryPath.d).toBe(
    `M ${graphLaneX(2)} 42 C ${graphLaneX(2)} 47.32 ${graphLaneX(0)} 50.68 ${graphLaneX(0)} 56`,
  )
  expect(rows.find((row) => row.commit.sha === 'shared')?.incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
})
it('marks unresolved ancestry in filtered history without synthesizing commits', () => {
  const rows = layoutGitGraph([commit('tip', ['hidden'])], false, true)
  const [path] = graphRowPaths(rows, false, 28)

  expect(rows).toHaveLength(1)
  expect(path).toMatchObject({
    id: 'edge:tip:0',
    colorLane: 0,
    fromSha: 'tip',
    toSha: 'hidden',
    dashed: true,
    minY: 14,
    maxY: 28,
  })
  expect(path.d).toBe(`M ${graphLaneX(0)} 14 L ${graphLaneX(0)} 28`)
})
it('does not reserve a phantom baseline lane when the baseline commit is absent', () => {
  const state = layoutGitGraphWithState(
    [commit('filtered-tip', ['head'])],
    false,
    true,
    false,
    [],
    'head',
  )
  const row = state.rows[0]
  const [path] = graphRowPaths(state.rows, false, 28)

  expect(row.lane).toBe(0)
  expect(row.width).toBe(1)
  expect(row.incoming).toBe(false)
  expect(state.lanes).toEqual([{ sha: 'head', colorLane: 0 }])
  expect(path).toMatchObject({ fromSha: 'filtered-tip', toSha: 'head', startLane: 0, endLane: 0 })
  expect(state.truncated).toBe(false)
})
it('keeps an absent full-history baseline reserved but invisible until a real parent edge reaches it', () => {
  const fanOut = 12
  const firstPageCommits = Array.from({ length: fanOut }, (_, index) =>
    commit(`tip-${index}`, [`parent-${index}`]),
  )
  const firstPage = layoutGitGraphWithState(firstPageCommits, false, false, false, [], 'head')
  const initialPaths = graphRowPaths(firstPage.rows, false, 28)

  expect(firstPage.rows.map((row) => row.lane)).toEqual(
    Array.from({ length: fanOut }, (_, index) => index + 1),
  )
  expect(Math.max(...firstPage.rows.map((row) => row.width))).toBeGreaterThanOrEqual(fanOut + 1)
  expect(firstPage.lanes[0]).toEqual({ sha: 'head', colorLane: 0, reserved: true })
  expect(initialPaths.every((path) => path.startLane !== 0 && path.endLane !== 0)).toBe(true)

  const continuation = layoutGitGraphWithState(
    [commit('parent-3', ['head']), commit('head', ['root'])],
    false,
    false,
    true,
    firstPage.lanes,
  )
  const continuedPaths = graphRowPaths(continuation.rows, false, 28)

  expect(continuation.rows[0].edges.find((edge) => edge.fromNode)).toMatchObject({
    to: 4,
    toSha: 'head',
  })
  expect(continuation.rows[1].incoming).toBe(false)
  expect(continuation.rows[1].incomingEdges).toContainEqual({
    from: 4,
    to: 0,
    colorLane: 4,
    dashed: false,
    toNode: true,
  })
  expect(
    continuedPaths.some((path) => path.id === 'incoming:head:4' && path.toSha === 'head'),
  ).toBe(true)
  expect(continuation.lanes[0]).toEqual({ sha: 'root', colorLane: 0 })
})
it('connects the working route to a resident HEAD or its reserved HEAD baseline lane', () => {
  const commits = [commit('tip', ['head']), commit('head', ['root'])]
  const input = {
    enabled: true,
    searching: false,
    ascending: false,
    firstPageOffset: 0,
    head: 'head',
    baseline: 'head',
    firstPageCommits: commits,
  }

  expect(shouldConnectWorkingTreeRoute(input)).toBe(true)
  expect(shouldConnectWorkingTreeRoute({ ...input, firstPageCommits: [commits[0]] })).toBe(true)
  expect(
    shouldConnectWorkingTreeRoute({
      ...input,
      baseline: 'other-branch-tip',
      firstPageCommits: [commits[0]],
    }),
  ).toBe(false)
  expect(
    shouldConnectWorkingTreeRoute({
      ...input,
      baseline: 'other-branch-tip',
    }),
  ).toBe(true)
  expect(shouldConnectWorkingTreeRoute({ ...input, firstPageOffset: 200 })).toBe(false)
  expect(shouldConnectWorkingTreeRoute({ ...input, ascending: true })).toBe(false)
  expect(shouldConnectWorkingTreeRoute({ ...input, searching: true })).toBe(false)
  expect(shouldConnectWorkingTreeRoute({ ...input, enabled: false })).toBe(false)
})
it('keeps the uncommitted route continuous when the HEAD branch is more than one page away', () => {
  const sideHistory = Array.from({ length: 240 }, (_, index) =>
    commit(`side-${index}`, [index < 239 ? `side-${index + 1}` : 'base']),
  )
  const firstPage = sideHistory.slice(0, 200)
  expect(
    shouldConnectWorkingTreeRoute({
      enabled: true,
      searching: false,
      ascending: false,
      firstPageOffset: 0,
      head: 'head',
      baseline: 'head',
      firstPageCommits: firstPage,
    }),
  ).toBe(true)

  const partial = layoutGitGraph(
    [commit('*', ['head']), ...firstPage],
    false,
    false,
    false,
    [],
    'head',
  )
  const complete = layoutGitGraph(
    [commit('*', ['head']), ...sideHistory, commit('head', ['base']), commit('base', [])],
    false,
    false,
    false,
    [],
    'head',
  )
  const headIndex = complete.findIndex((row) => row.commit.sha === 'head')

  for (const rowHeight of [22, 28, 36]) {
    const partialPaths = graphRowPaths(partial, false, rowHeight).filter((path) => path.working)
    expect(partialPaths).toHaveLength(firstPage.length + 1)
    for (const [index, path] of partialPaths.slice(1).entries()) {
      const previous = partialPaths[index]
      expect(previous.endY).toBe(path.startY)
      expect(previous.endLane).toBe(path.startLane)
      expect(path.startLane).toBe(0)
      expect(path.endLane).toBe(0)
    }

    const completePaths = graphRowPaths(complete, false, rowHeight).filter((path) => path.working)
    expect(completePaths).toHaveLength(headIndex + 1)
    expect(completePaths.at(-1)?.id).toBe('incoming:head:0')
    for (const [index, path] of completePaths.slice(1).entries()) {
      const previous = completePaths[index]
      expect(previous.endY).toBe(path.startY)
      expect(previous.endLane).toBe(path.startLane)
    }
  }
})
it('keeps the graph within shared lane and parent budgets and reports every omitted route', () => {
  expect(GRAPH_MAX_LANES).toBe(64)
  expect(GRAPH_MAX_PARENTS_PER_COMMIT).toBe(64)
  const commits = [
    ...Array.from({ length: GRAPH_MAX_LANES + 1 }, (_, index) =>
      commit(`tip-${index}`, ['shared']),
    ),
    commit('shared', []),
  ]
  const state = layoutGitGraphWithState(commits, false, false)
  const omitted = state.rows.find((row) => row.commit.sha === `tip-${GRAPH_MAX_LANES}`)!
  const continuing = layoutGitGraphWithState(
    [commit('later-tip', ['later-root'])],
    false,
    false,
    false,
    state.lanes,
    '',
    state.truncated,
  )
  const parentOverflow = layoutGitGraphWithState(
    [
      {
        ...commit('wide-merge', ['first', 'second']),
        parentsTruncated: true,
      },
    ],
    false,
    false,
  )
  const manyParents = Array.from(
    { length: GRAPH_MAX_PARENTS_PER_COMMIT + 1 },
    (_, index) => `parent-${index}`,
  )
  const cappedParents = layoutGitGraphWithState([commit('wide-merge', manyParents)], false, false)

  expect(state.truncated).toBe(true)
  expect(state.lanes.length).toBeLessThanOrEqual(GRAPH_MAX_LANES)
  expect(omitted.nodeOmitted).toBe(true)
  expect(omitted.edges).toHaveLength(GRAPH_MAX_LANES)
  expect(omitted.edges.every((edge) => !edge.fromNode && edge.from === edge.to)).toBe(true)
  expect(continuing.truncated).toBe(true)
  expect(parentOverflow.truncated).toBe(true)
  expect(parentOverflow.rows[0].edges).toHaveLength(2)
  expect(cappedParents.truncated).toBe(true)
  expect(cappedParents.rows[0].edges).toHaveLength(GRAPH_MAX_PARENTS_PER_COMMIT)
  expect(
    graphRowPaths(cappedParents.rows, false, 28)
      .filter((path) => path.fromSha === 'wide-merge')
      .map((path) => path.toSha),
  ).toEqual(manyParents.slice(0, GRAPH_MAX_PARENTS_PER_COMMIT))
})
it('keeps surviving parent edges attached to their actual SHA after an earlier edge is omitted', () => {
  const initialLanes = Array.from({ length: GRAPH_MAX_LANES }, (_, index) => ({
    sha:
      index === 0 ? 'shared-parent' : index === GRAPH_MAX_LANES - 1 ? 'merge' : `active-${index}`,
    colorLane: index,
  }))
  const state = layoutGitGraphWithState(
    [commit('merge', ['first-parent', 'omitted-parent', 'shared-parent'])],
    false,
    false,
    false,
    initialLanes,
  )
  const parentPaths = graphRowPaths(state.rows, false, 28).filter(
    (path) => path.fromSha === 'merge',
  )

  expect(state.truncated).toBe(true)
  expect(parentPaths.map((path) => path.toSha)).toEqual(['first-parent', 'shared-parent'])
})
it('uses one compact lane grid for graph nodes, connectors and column width', () => {
  expect(GRAPH_LANE_WIDTH).toBe(11)
  expect(graphLaneX(0)).toBe(22)
  expect(graphLaneX(1) - graphLaneX(0)).toBe(GRAPH_LANE_WIDTH)
  expect(graphNodeCenterY(28)).toBe(14)
  const paths = graphRowPaths(
    layoutGitGraph([commit('tip', ['parent']), commit('parent', [])], false, false),
    false,
    28,
  )
  expect(paths[0].d).toBe(`M ${graphLaneX(0)} 14 L ${graphLaneX(0)} 28`)
  expect(paths[1].d).toBe(`M ${graphLaneX(0)} 28 L ${graphLaneX(0)} 42`)
  expect(paths[0].endY).toBe(paths[1].startY)
  expect(graphColumnWidthForLanes(1)).toBe(76)
  expect(graphColumnWidthForLanes(5)).toBe(86)
  expect(graphColumnWidthForLanes(20)).toBe(251)
  expect(graphColumnWidthForLanes(30)).toBe(361)
  expect(graphColumnWidthForLanes(64)).toBe(735)
})
it('uses one shallow cubic for a real lane transfer, then continues vertically', () => {
  for (const rowHeight of [22, 28, 36]) {
    const rows = layoutGitGraph(
      [
        commit('merge', ['main', 'feature']),
        commit('main', ['base']),
        commit('feature', ['base']),
        commit('base', []),
      ],
      false,
      false,
    )
    const paths = graphRowPaths(rows, false, rowHeight)
    const path = paths.find((item) => item.id === 'edge:merge:1')
    const feature = rows.find((row) => row.commit.sha === 'feature')!
    const startY = rowHeight / 2
    const firstControlY = startY + (rowHeight - startY) * 0.38
    const secondControlY = startY + (rowHeight - startY) * 0.62

    expect(path).toMatchObject({
      colorLane: feature.lane,
      startLane: 0,
      endLane: feature.lane,
      startY,
      endY: rowHeight,
      minY: startY,
      maxY: rowHeight,
    })
    expect(path?.d).toBe(
      `M ${graphLaneX(0)} ${startY} C ${graphLaneX(0)} ${firstControlY} ${graphLaneX(feature.lane)} ${secondControlY} ${graphLaneX(feature.lane)} ${rowHeight}`,
    )
    expect(path?.d.match(/C/g)).toHaveLength(1)
    expect(path?.d.match(/L/g) ?? []).toHaveLength(0)
    expect(path?.d.match(/M/g)).toHaveLength(1)

    const through = paths.find(
      (item) =>
        item.startLane === feature.lane && item.startY === rowHeight && item.endY === rowHeight * 2,
    )
    const intoFeature = paths.find((item) => item.id === `incoming:feature:${feature.lane}`)
    expect(through).toBeDefined()
    expect(intoFeature).toMatchObject({
      startLane: feature.lane,
      endLane: feature.lane,
      startY: rowHeight * 2,
      endY: rowHeight * 2.5,
    })
  }
})
it('keeps cross-lane cubic tangents smooth in both sort directions and every density', () => {
  for (const rowHeight of [22, 28, 36]) {
    for (const ascending of [false, true]) {
      for (const [fromLane, toLane] of [
        [0, 6],
        [6, 0],
      ] as const) {
        const rows = [
          {
            commit: commit('tip', ['parent']),
            lane: fromLane,
            colorLane: fromLane,
            incoming: false,
            incomingEdges: [],
            edges: [
              {
                from: fromLane,
                to: toLane,
                colorLane: toLane,
                dashed: false,
                fromNode: true,
              },
            ],
            width: 7,
          },
          {
            commit: commit('parent', []),
            lane: toLane,
            colorLane: toLane,
            incoming: true,
            incomingEdges: [],
            edges: [],
            width: 7,
          },
        ]
        const path = graphRowPaths(rows, ascending, rowHeight).find(
          (item) => item.id === 'edge:tip:0',
        )!
        const startY = rowHeight / 2
        const endY = ascending ? 0 : rowHeight
        const firstControlY = startY + (endY - startY) * 0.38
        const secondControlY = startY + (endY - startY) * 0.62
        const expectedPath = `M ${graphLaneX(fromLane)} ${startY} C ${graphLaneX(fromLane)} ${firstControlY} ${graphLaneX(toLane)} ${secondControlY} ${graphLaneX(toLane)} ${endY}`
        expect(path).toMatchObject({ startLane: fromLane, endLane: toLane, startY, endY })
        expect(path.d).toBe(expectedPath)
        expect(path.d.match(/L/g) ?? []).toHaveLength(0)
        expect(path.d.match(/C/g)).toHaveLength(1)
        expect(path.minY).toBe(Math.min(startY, endY))
        expect(path.maxY).toBe(Math.max(startY, endY))
      }
    }
  }
})
it('routes a distant parent through its lane and joins the actual parent row', () => {
  const rows = [
    {
      commit: commit('tip', ['base']),
      lane: 14,
      colorLane: 14,
      incoming: false,
      incomingEdges: [],
      edges: [{ from: 14, to: 14, colorLane: 14, dashed: false, fromNode: true }],
      width: 15,
    },
    {
      commit: commit('base', []),
      lane: 0,
      colorLane: 0,
      incoming: true,
      incomingEdges: [{ from: 14, to: 0, colorLane: 14, dashed: false, toNode: true }],
      edges: [],
      width: 15,
    },
  ]
  const paths = graphRowPaths(rows, false, 28)
  const path = paths.find((item) => item.id === 'edge:tip:0')!
  const parentArrival = paths.find((item) => item.id === 'incoming:base:14')!

  expect(path.fromSha).toBe('tip')
  expect(path.toSha).toBe('base')
  expect(path.colorLane).toBe(14)
  expect(path.d).toBe(`M ${graphLaneX(14)} 14 L ${graphLaneX(14)} 28`)
  expect(path.endY).toBe(parentArrival.startY)
  expect(parentArrival.d).toBe(
    `M ${graphLaneX(14)} 28 C ${graphLaneX(14)} 33.32 ${graphLaneX(0)} 36.68 ${graphLaneX(0)} 42`,
  )
  expect(path.endLane).toBe(parentArrival.startLane)
  expect(parentArrival.endY).toBe(42)
  expect(parentArrival.endLane).toBe(0)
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
it('does not add a leading stub to a checked-out tip without a working-tree row', () => {
  const emptySeed = layoutGitGraphWithState([], false, false, false, [], 'head')
  expect(emptySeed.lanes).toEqual([])

  const rows = layoutGitGraph(
    [
      commit('head', ['base', 'side']),
      commit('base', ['root']),
      commit('side', ['root']),
      commit('root', []),
    ],
    false,
    false,
    false,
    emptySeed.lanes,
    'head',
  )
  const paths = graphRowPaths(rows, false, 28)

  expect(rows[0].incoming).toBe(false)
  expect(paths.some((path) => path.id === 'incoming:head:0')).toBe(false)
  expect(paths.filter((path) => path.fromSha === 'head').map((path) => path.toSha)).toEqual([
    'base',
    'side',
  ])
  expect(paths.filter((path) => path.fromSha === 'head').every((path) => path.startY === 14)).toBe(
    true,
  )

  const withWorkingRow = layoutGitGraph(
    [commit('*', ['head']), commit('head', ['base']), commit('base', [])],
    false,
    false,
  )
  const connectedPaths = graphRowPaths(withWorkingRow, false, 28)
  const workingPath = connectedPaths.find((path) => path.id === 'edge:*:0')!
  const headPath = connectedPaths.find((path) => path.id === 'incoming:head:0')!

  expect(withWorkingRow.find((row) => row.commit.sha === 'head')?.incoming).toBe(true)
  expect(workingPath.endY).toBe(headPath.startY)
  expect(workingPath.endLane).toBe(headPath.startLane)
})

it('keeps the working-tree path muted through parallel history and stops at HEAD', () => {
  const rows = layoutGitGraph(
    [
      commit('*', ['head']),
      commit('side-tip', ['side-mid']),
      commit('side-mid', ['side-parent']),
      commit('side-parent', ['base']),
      commit('head', ['base']),
      commit('base', ['root']),
      commit('root', []),
    ],
    false,
    false,
  )
  const headIndex = rows.findIndex((row) => row.commit.sha === 'head')

  for (const rowHeight of [22, 28, 36]) {
    const paths = graphRowPaths(rows, false, rowHeight)
    const workingPaths = paths.filter((path) => path.working).sort((a, b) => a.minY - b.minY)

    expect(workingPaths).toHaveLength(headIndex + 1)
    expect(workingPaths[0].id).toBe('edge:*:0')
    expect(workingPaths.at(-1)?.id).toBe('incoming:head:0')
    for (const [index, path] of workingPaths.slice(1).entries()) {
      const previous = workingPaths[index]
      expect(previous.endY).toBe(path.startY)
      expect(previous.endLane).toBe(path.startLane)
    }

    const headParentPath = paths.find((path) => path.id === 'edge:head:0')!
    const parallelTrack = paths.find((path) => path.id.startsWith('through:head:'))!
    expect(headParentPath.working).toBe(false)
    expect(parallelTrack.working).toBe(false)
    expect(parallelTrack.colorLane).not.toBe(workingPaths[0].colorLane)
  }
})

it('layers multiple colored paths over the muted route in every graph view', () => {
  const history = [
    commit('branch-a', ['head']),
    commit('branch-b', ['head']),
    commit('branch-c', ['head']),
    commit('head', ['base']),
    commit('base', []),
  ]

  for (const ascending of [false, true]) {
    const input = ascending ? [...history].reverse() : history
    const rows = layoutGitGraph([commit('*', ['head']), ...input], ascending, false)
    const headRow = rows.findIndex((row) => row.commit.sha === 'head')

    for (const rowHeight of [22, 28, 36]) {
      const pathsByRow = graphRowPathsByRow(rows, ascending, rowHeight)
      for (const [visibleStart, visibleEnd] of [
        [0, rows.length],
        [Math.max(1, headRow - 1), Math.min(rows.length, headRow + 2)],
      ]) {
        const candidates = pathsByRow
          .slice(Math.max(0, visibleStart - 1), Math.min(pathsByRow.length, visibleEnd + 1))
          .flat()
          .filter(
            (path) => path.maxY >= visibleStart * rowHeight && path.minY <= visibleEnd * rowHeight,
          )
        const painted = graphVisiblePaths(pathsByRow, visibleStart, visibleEnd, rowHeight, true)
        const workingPaths = painted.filter((path) => path.working)
        const coloredPaths = painted.filter((path) => !path.working && !path.overlay)
        const overlayPaths = painted.filter((path) => path.overlay)
        const mergeLayers = painted.filter((path) => path.id.startsWith('incoming:head:'))

        expect(painted).toEqual([...workingPaths, ...coloredPaths, ...overlayPaths])
        expect(coloredPaths).toEqual(candidates.filter((path) => !path.working && !path.overlay))
        expect(overlayPaths).toEqual(candidates.filter((path) => path.overlay))
        expect(mergeLayers.map((path) => [path.id, path.colorLane])).toEqual([
          ['incoming:head:0', 0],
          ['incoming:head:1', 1],
          ['incoming:head:2', 2],
          ['incoming:head:3', 3],
        ])
        expect(mergeLayers.at(-1)?.colorLane).toBe(3)
        expect(mergeLayers.every((path) => path.toSha === 'head')).toBe(true)
        expect(mergeLayers.slice(1).every((path) => !path.working)).toBe(true)
        expect(
          overlayPaths
            .filter((path) => path.id.startsWith('overlay:incoming:head:0:'))
            .map((path) => path.colorLane),
        ).toEqual([1, 2, 3])
      }
    }
  }
})

it('uses the matched parent lane color over the working underlay until HEAD', () => {
  const rows = layoutGitGraph(
    [
      commit('*', ['head']),
      commit('merge-yellow', ['yellow-base', 'head']),
      commit('yellow-base', ['yellow-root']),
      commit('merge-blue', ['blue-base', 'head']),
      commit('blue-base', ['blue-root']),
      commit('head', ['base']),
      commit('base', ['root']),
      commit('root', []),
    ],
    false,
    false,
  )
  const pathsByRow = graphRowPathsByRow(rows, false, 28)
  const path = (id: string) => pathsByRow.flat().find((item) => item.id === id)
  const overlays = (id: string) =>
    pathsByRow.flat().filter((item) => item.id.startsWith(`overlay:${id}:`))

  expect(rows.find((row) => row.commit.sha === 'merge-yellow')).toMatchObject({
    lane: 1,
    colorLane: 1,
  })
  expect(rows.find((row) => row.commit.sha === 'merge-blue')).toMatchObject({
    lane: 2,
    colorLane: 2,
  })
  expect(path('edge:merge-yellow:1')).toMatchObject({ toSha: 'head', colorLane: 0 })
  expect(path('edge:merge-blue:1')).toMatchObject({ toSha: 'head', colorLane: 0 })
  expect(path('edge:merge-yellow:1')?.colorLane).not.toBe(
    rows.find((row) => row.commit.sha === 'merge-yellow')?.colorLane,
  )
  expect(path('edge:merge-blue:1')?.colorLane).not.toBe(
    rows.find((row) => row.commit.sha === 'merge-blue')?.colorLane,
  )

  expect(path('through:merge-yellow:0:0')).toMatchObject({ working: true, colorLane: 0 })
  expect(overlays('through:merge-yellow:0:0')).toHaveLength(0)
  expect(overlays('through:yellow-base:0:0').map((item) => item.colorLane)).toEqual([0])
  expect(overlays('through:merge-blue:0:0').map((item) => item.colorLane)).toEqual([0])
  expect(overlays('through:blue-base:0:0').map((item) => item.colorLane)).toEqual([0])
  expect(overlays('incoming:head:0').map((item) => item.colorLane)).toEqual([0])

  const visible = graphVisiblePaths(pathsByRow, 0, rows.length, 28, true)
  expect(visible.filter((item) => item.overlay).every((item) => item.colorLane === 0)).toBe(true)
  expect(visible.filter((item) => item.working).every((item) => item.colorLane === 0)).toBe(true)

  const withoutWorking = layoutGitGraph(
    [commit('merge', ['base', 'head']), commit('head', ['base']), commit('base', [])],
    false,
    false,
  )
  expect(graphRowPaths(withoutWorking, false, 28).some((item) => item.overlay)).toBe(false)
})

it('keeps the exact matched parent lane color until its real target', () => {
  const history = [
    commit('seed-target', ['target']),
    commit('merge-yellow', ['yellow-parent', 'target']),
    commit('yellow-parent', ['yellow-root']),
    commit('merge-blue', ['blue-parent', 'target']),
    commit('blue-parent', ['blue-root']),
    commit('head', ['head-base']),
    commit('target', ['target-root']),
    commit('yellow-root', []),
    commit('blue-root', []),
    commit('head-base', []),
    commit('target-root', []),
  ]

  for (const ascending of [false, true]) {
    const input = ascending ? [...history].reverse() : history
    const rows = layoutGitGraph([commit('*', ['head']), ...input], ascending, false)
    const rowFor = (sha: string) => rows.find((row) => row.commit.sha === sha)!
    const rowIndex = (sha: string) => rows.findIndex((row) => row.commit.sha === sha)
    const destinationLane = rowFor('seed-target').edges.find((edge) => edge.fromNode)!.to
    const yellowJoin = rowFor('merge-yellow').edges.find(
      (edge) => edge.fromNode && edge.to === destinationLane,
    )!
    const blueJoin = rowFor('merge-blue').edges.find(
      (edge) => edge.fromNode && edge.to === destinationLane,
    )!
    const yellowParentColor = yellowJoin.colorLane
    const blueParentColor = blueJoin.colorLane
    const target = rowFor('target')

    expect(yellowJoin).toBeDefined()
    expect(blueJoin).toBeDefined()
    expect(yellowJoin.to).toBe(destinationLane)
    expect(blueJoin.to).toBe(destinationLane)
    expect(target.lane).toBe(destinationLane)
    expect(rowFor('merge-yellow').colorLane).not.toBe(yellowParentColor)
    expect(rowFor('merge-blue').colorLane).not.toBe(blueParentColor)
    expect(yellowParentColor).toBe(rowFor('seed-target').colorLane)
    expect(blueParentColor).toBe(yellowParentColor)

    const viewportStart = Math.min(rowIndex('blue-parent'), rowIndex('target'))
    const viewportEnd = Math.max(rowIndex('blue-parent'), rowIndex('target')) + 1
    expect(Math.max(...rows.map((row) => row.width))).toBe(4)

    for (const rowHeight of [22, 28, 36]) {
      const pathsByRow = graphRowPathsByRow(rows, ascending, rowHeight)
      const overlaysFor = (sha: string) =>
        pathsByRow[rowIndex(sha)].filter(
          (path) =>
            path.overlay && path.startLane === destinationLane && path.endLane === destinationLane,
        )

      expect(overlaysFor('merge-yellow')).toHaveLength(0)
      expect(overlaysFor('yellow-parent').map((path) => path.colorLane)).toEqual([
        yellowParentColor,
      ])
      expect(overlaysFor('merge-blue').map((path) => path.colorLane)).toEqual([yellowParentColor])
      expect(overlaysFor('blue-parent').map((path) => path.colorLane)).toEqual([yellowParentColor])
      expect(overlaysFor('target').map((path) => path.colorLane)).toEqual([yellowParentColor])

      const targetBase = pathsByRow[rowIndex('blue-parent')].find(
        (path) =>
          !path.overlay && path.startLane === destinationLane && path.endLane === destinationLane,
      )!
      expect(targetBase.colorLane).toBe(rowFor('seed-target').colorLane)
      expect(overlaysFor('blue-parent').every((path) => path.d === targetBase.d)).toBe(true)

      for (const [visibleStart, visibleEnd] of [
        [0, rows.length],
        [viewportStart, viewportEnd],
      ]) {
        const viewport = graphVisiblePaths(pathsByRow, visibleStart, visibleEnd, rowHeight, true)
        const visibleOverlays = viewport.filter((path) => path.overlay)
        expect(visibleOverlays.length).toBeGreaterThan(0)
        expect(visibleOverlays.every((path) => path.colorLane === yellowParentColor)).toBe(true)
      }
    }
  }

  const complete = layoutGitGraphWithState(history, false, false, false, [], 'head')
  const firstPage = layoutGitGraphWithState(history.slice(0, 3), false, false, false, [], 'head')
  const targetLaneState = firstPage.lanes.find((path) => path?.sha === 'target')
  const continuedPage = layoutGitGraphWithState(
    history.slice(3),
    false,
    false,
    false,
    firstPage.lanes,
  )

  expect(targetLaneState?.overlayColorLanes).toEqual([
    complete.rows
      .find((row) => row.commit.sha === 'merge-yellow')
      ?.edges.filter((edge) => edge.fromNode)[1]?.colorLane,
  ])
  expect(continuedPage.rows).toEqual(complete.rows.slice(3))
  expect(continuedPage.lanes).toEqual(complete.lanes)
})

it('starts the working node and checked-out baseline on the first lane', () => {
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
  expect(rows[0].lane).toBe(0)
  expect(rows[1].lane).toBe(1)
  expect(rows[2].lane).toBe(0)
  expect(rows[2].incoming).toBe(true)
  expect(rows[1].incoming).toBe(false)
  expect(graphRowPaths(rows, false, 28).find((path) => path.id === 'edge:*:0')).toMatchObject({
    working: true,
    colorLane: 0,
    startLane: 0,
    endLane: 0,
    startY: 14,
    endY: 28,
    fromSha: '*',
    toSha: 'head',
  })
  expect(layoutGitGraph([commit('page', ['parent'])], false, false, true)[0].incoming).toBe(true)
})

it('matches SourceTree with the working row and checked-out baseline left of parallel tips', () => {
  const history = [
    commit('first-tip', ['first-parent']),
    commit('second-tip', ['second-parent']),
    commit('head', ['base']),
    commit('first-parent', ['base']),
    commit('second-parent', ['base']),
    commit('base', []),
  ]
  const rows = layoutGitGraph([commit('*', ['head']), ...history], false, false)
  const lane = (sha: string) => rows.find((row) => row.commit.sha === sha)!.lane

  expect(lane('first-tip')).toBe(1)
  expect(lane('second-tip')).toBe(2)
  expect(lane('head')).toBe(0)
  expect(lane('first-parent')).toBe(1)
  expect(lane('second-parent')).toBe(2)
  expect(lane('base')).toBe(0)
  expect(lane('*')).toBe(0)

  const workingPath = graphRowPaths(rows, false, 28).find((path) => path.id === 'edge:*:0')!
  expect(workingPath.d).toBe(`M ${graphLaneX(0)} 14 L ${graphLaneX(0)} 28`)
  expect(workingPath.endY).toBeLessThan(2 * 28)
  expect(
    graphRowPaths(rows, false, 28)
      .filter((path) => !path.working)
      .every((path) => path.maxY - path.minY <= 28),
  ).toBe(true)

  const oldest = layoutGitGraph([...history].reverse(), true, false, false, [], 'head')
  expect(new Map(oldest.map((row) => [row.commit.sha, row.lane]))).toEqual(
    new Map(rows.filter((row) => row.commit.sha !== '*').map((row) => [row.commit.sha, row.lane])),
  )
})

it('keeps a branch parent on its own lane until the shared parent node', () => {
  const commits = [
    commit('older-child', ['d42d024c']),
    commit('f3fee51e', ['d42d024c']),
    commit('d42d024c', ['root']),
    commit('root', []),
  ]
  const full = layoutGitGraphWithState(commits, false, false)
  const olderChild = full.rows.find((row) => row.commit.sha === 'older-child')!
  const branch = full.rows.find((row) => row.commit.sha === 'f3fee51e')!
  const parent = full.rows.find((row) => row.commit.sha === 'd42d024c')!
  const branchEdge = branch.edges.find((edge) => edge.fromNode)!
  const paths = graphRowPaths(full.rows, false, 28)

  expect(branch.lane).toBe(1)
  expect(branchEdge).toMatchObject({ from: 1, to: 1, fromNode: true })
  expect(olderChild.edges.find((edge) => edge.fromNode)?.to).toBe(0)
  expect(parent.incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
  expect(paths.find((path) => path.id === 'edge:f3fee51e:0')?.d).toBe(
    `M ${graphLaneX(1)} 42 L ${graphLaneX(1)} 56`,
  )
  expect(paths.find((path) => path.id === 'incoming:d42d024c:1')).toMatchObject({
    startLane: 1,
    endLane: 0,
    startY: 56,
    endY: 70,
    colorLane: 1,
  })
  expect(paths.find((path) => path.id === 'incoming:d42d024c:1')?.d).toBe(
    `M ${graphLaneX(1)} 56 C ${graphLaneX(1)} 61.32 ${graphLaneX(0)} 64.68 ${graphLaneX(0)} 70`,
  )
  expect(paths.find((path) => path.id === 'through:f3fee51e:0:0')).toMatchObject({
    startLane: 0,
    endLane: 0,
    colorLane: 0,
  })
  expect(paths.find((path) => path.id === 'through:f3fee51e:0:0')?.d).toBe(
    `M ${graphLaneX(0)} 28 L ${graphLaneX(0)} 56`,
  )

  const firstPage = layoutGitGraphWithState(commits.slice(0, 2), false, false)
  const nextPage = layoutGitGraphWithState(commits.slice(2), false, false, false, firstPage.lanes)
  expect(firstPage.lanes).toEqual([
    { sha: 'd42d024c', colorLane: 0 },
    { sha: 'd42d024c', colorLane: 1 },
  ])
  expect(nextPage.rows).toEqual(full.rows.slice(2))
})

it('keeps nine same-parent paths distinct and brings every lane into the commit dot', () => {
  const count = 9
  const commits = [
    ...Array.from({ length: count }, (_, index) => commit(`tip-${index}`, ['shared'])),
    commit('shared', ['root']),
    commit('root', []),
  ]
  const rows = layoutGitGraph(commits, false, false)
  const shared = rows.find((row) => row.commit.sha === 'shared')!
  const paths = graphRowPaths(rows, false, 28)
  const sharedIndex = rows.indexOf(shared)
  const centerY = sharedIndex * 28 + graphNodeCenterY(28)
  const arrivals = paths.filter((path) => path.id.startsWith('incoming:shared:'))

  expect(shared.lane).toBe(0)
  expect(shared.incomingEdges.map((edge) => edge.from)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  expect(Math.max(...rows.map((row) => row.width))).toBe(count)
  expect(arrivals).toHaveLength(count)
  for (let lane = 0; lane < count; lane++) {
    const arrival = arrivals.find((path) => path.id === `incoming:shared:${lane}`)!
    const parentEdge = paths.find((path) => path.id === `edge:tip-${lane}:0`)!

    expect(parentEdge).toMatchObject({ colorLane: lane, startLane: lane, endLane: lane })
    expect(arrival).toMatchObject({ colorLane: lane, startLane: lane, endLane: shared.lane })
    expect(arrival.d.endsWith(`${graphLaneX(shared.lane)} ${centerY}`)).toBe(true)
    for (const [rowIndex, row] of rows.entries()) {
      if (rowIndex <= lane || rowIndex >= sharedIndex) continue
      expect(
        paths.find(
          (path) =>
            path.id.startsWith(`through:${row.commit.sha}:`) &&
            path.startLane === lane &&
            path.endLane === lane,
        ),
      ).toMatchObject({ colorLane: lane })
    }
  }

  for (const rowHeight of [22, 28, 36]) {
    for (const ascending of [false, true]) {
      const orderedRows = ascending ? layoutGitGraph([...commits].reverse(), true, false) : rows
      const orderedPaths = graphRowPaths(orderedRows, ascending, rowHeight)
      const orderedShared = orderedRows.find((row) => row.commit.sha === 'shared')!
      const fanPaths = orderedPaths
        .filter(
          (path) => path.id.startsWith('incoming:shared:') && path.startLane !== orderedShared.lane,
        )
        .sort((left, right) => left.startLane - right.startLane)
      const controlYs = fanPaths.map(graphCurveControlYsForTest)
      const sharedBendYs = controlYs.map((values) => values[0])
      const arrivalYs = controlYs.map((values) => values[1])

      expect(fanPaths).toHaveLength(count - 1)
      expect(
        controlYs.every((values) => values.length === 2 && values.every(Number.isFinite)),
      ).toBe(true)
      expect(new Set(sharedBendYs).size).toBe(1)
      expect(new Set(arrivalYs).size).toBe(1)
      for (const path of fanPaths) {
        expect(path.d.endsWith(`${graphLaneX(orderedShared.lane)} ${path.endY}`)).toBe(true)
      }
    }
  }
})

it('keeps dense fan-in curves aligned without widening the graph', () => {
  for (const laneCount of [3, 9, 18]) {
    const commits = [
      ...Array.from({ length: laneCount }, (_, index) => commit(`tip-${index}`, ['shared'])),
      commit('shared', []),
    ]

    for (const rowHeight of [22, 28, 36]) {
      for (const ascending of [false, true]) {
        const orderedInput = ascending ? [...commits].reverse() : commits
        const rows = layoutGitGraph(orderedInput, ascending, false)
        const shared = rows.find((row) => row.commit.sha === 'shared')!
        const paths = graphRowPaths(rows, ascending, rowHeight)
        const incomingPaths = paths
          .filter(
            (path) => path.id.startsWith('incoming:shared:') && path.startLane !== shared.lane,
          )
          .sort((left, right) => left.startLane - right.startLane)
        const controlYs = incomingPaths.map(graphCurveControlYsForTest)
        const sharedBendYs = controlYs.map((values) => values[0])
        const arrivalYs = controlYs.map((values) => values[1])

        expect(incomingPaths).toHaveLength(laneCount - 1)
        expect(new Set(sharedBendYs).size).toBe(1)
        expect(new Set(arrivalYs).size).toBe(1)
        expect(
          incomingPaths.every((path) => path.d.endsWith(`${graphLaneX(shared.lane)} ${path.endY}`)),
        ).toBe(true)
        expect(Math.max(...rows.map((row) => row.width))).toBe(laneCount)
      }
    }
  }
})

it('selects only viewport graph paths across a thousand-commit history', () => {
  const commits = Array.from({ length: 250 }, (_, index) => 249 - index).flatMap((group) => [
    commit(`merge-${group}`, [`main-${group}`, `side-${group}`]),
    commit(`main-${group}`, [`base-${group}`]),
    commit(`side-${group}`, [`base-${group}`]),
    commit(`base-${group}`, group > 0 ? [`merge-${group - 1}`] : []),
  ])
  const rows = layoutGitGraph(commits, false, false)
  const pathsByRow = graphRowPathsByRow(rows, false, 28)
  const allPaths = graphRowPaths(rows, false, 28)
  const visible = graphVisiblePaths(pathsByRow, 500, 540, 28, false)
  const expected = allPaths.filter((path) => path.maxY >= 500 * 28 && path.minY <= 540 * 28)

  expect(rows).toHaveLength(1000)
  expect(Math.max(...rows.map((row) => row.width))).toBe(2)
  expect(rows.find((row) => row.commit.sha === 'base-249')?.incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
  expect(pathsByRow).toHaveLength(rows.length)
  expect(visible.map((path) => path.id)).toEqual(expected.map((path) => path.id))
  expect(visible.length).toBeLessThan(allPaths.length / 10)
})

it('keeps the checked-out baseline continuous when the working row is outside the viewport', () => {
  const history = [
    ...Array.from({ length: 600 }, (_, index) => commit(`orphan-${index}`, [])),
    commit('target', []),
    commit('*', ['target']),
  ]
  const rows = layoutGitGraphWithState(history, false, false).rows
  const targetIndex = rows.findIndex((row) => row.commit.sha === 'target')
  const pathsByRow = graphRowPathsByRow(rows, false, 28)
  const allPaths = pathsByRow.flat()
  const visibleStart = targetIndex - 5
  const visibleEnd = targetIndex + 5
  const visible = graphVisiblePaths(pathsByRow, visibleStart, visibleEnd, 28, true)
  const expected = allPaths.filter(
    (path) => path.maxY >= visibleStart * 28 && path.minY <= visibleEnd * 28,
  )

  expect(visible.map((path) => path.id).sort()).toEqual(expected.map((path) => path.id).sort())
  expect(visible.some((path) => path.id === 'edge:*:0')).toBe(false)
  expect(visible.some((path) => path.id === 'incoming:target:0' && path.toSha === 'target')).toBe(
    true,
  )
  expect(rows[0].lane).toBe(0)
  expect(rows[targetIndex].lane).toBe(0)
})

it('preserves active lane positions when the leading resident history page is trimmed', () => {
  const commits = [
    commit('merge', ['main', 'feature']),
    commit('main', ['base']),
    commit('feature', ['base']),
    commit('base', []),
  ]
  const full = layoutGitGraphWithState(commits, false, false)
  const firstPage = layoutGitGraphWithState(commits.slice(0, 2), false, false)
  const retainedPages = layoutGitGraphWithState(
    commits.slice(2),
    false,
    false,
    false,
    firstPage.lanes,
  )
  const incorrectlyRestarted = layoutGitGraph(commits.slice(2), false, false)

  expect(firstPage.lanes).toEqual([
    { sha: 'base', colorLane: 0 },
    { sha: 'feature', colorLane: 1 },
  ])
  expect(retainedPages.rows).toEqual(full.rows.slice(2))
  expect(retainedPages.lanes).toEqual(full.lanes)
  expect(incorrectlyRestarted[0].lane).not.toBe(full.rows[2].lane)
})

it('compacts released lane gaps while preserving each surviving path color', () => {
  const initialLanes = [
    { sha: 'left-path', colorLane: 0 },
    null,
    { sha: 'right-path', colorLane: 1 },
  ]
  const firstPage = layoutGitGraphWithState(
    [commit('new-tip', ['new-root']), commit('new-root', [])],
    false,
    false,
    false,
    initialLanes,
  )
  const reusedPage = layoutGitGraphWithState(
    [commit('later-tip', ['later-root'])],
    false,
    false,
    false,
    firstPage.lanes,
  )

  expect(firstPage.rows[0]).toMatchObject({ lane: 1, colorLane: 2, width: 3 })
  expect(firstPage.rows[1]).toMatchObject({ lane: 1, width: 3 })
  expect(firstPage.rows[1].edges).toContainEqual({
    from: 2,
    to: 1,
    colorLane: 1,
    dashed: false,
  })
  expect(firstPage.lanes).toEqual([
    { sha: 'left-path', colorLane: 0 },
    { sha: 'right-path', colorLane: 1 },
  ])
  expect(initialLanes).toEqual([
    { sha: 'left-path', colorLane: 0 },
    null,
    { sha: 'right-path', colorLane: 1 },
  ])
  expect(reusedPage.rows[0]).toMatchObject({ lane: 2, colorLane: 2, width: 3 })
})

it('uses graph order when no baseline reference is available', () => {
  const commits = [
    commit('side-tip', ['side-parent']),
    commit('head', ['mainline']),
    commit('side-parent', ['mainline']),
    commit('mainline', ['root']),
    commit('root', []),
  ]
  const newest = layoutGitGraph(commits, false, false)
  const lane = (sha: string) => newest.find((row) => row.commit.sha === sha)!.lane

  expect(lane('side-tip')).toBe(0)
  expect(lane('head')).toBe(1)
  expect(lane('side-parent')).toBe(lane('side-tip'))
  expect(lane('mainline')).toBe(0)
  expect(lane('root')).toBe(0)
  expect(
    newest
      .find((row) => row.commit.sha === 'side-parent')!
      .edges.some((edge) => edge.fromNode && edge.from === 0 && edge.to === 0),
  ).toBe(true)

  const oldest = layoutGitGraph([...commits].reverse(), true, false)
  expect(new Map(oldest.map((row) => [row.commit.sha, row.lane]))).toEqual(
    new Map(newest.map((row) => [row.commit.sha, row.lane])),
  )
})

it('joins first-parent node segments exactly at row boundaries at every density', () => {
  const commits = [
    commit('tip', ['parent-1']),
    commit('parent-1', ['parent-2']),
    commit('parent-2', ['parent-3']),
    commit('parent-3', []),
  ]
  const rows = layoutGitGraph(commits, false, false)

  expect(rows.map((row) => row.lane)).toEqual([0, 0, 0, 0])
  expect(rows.map((row) => row.incoming)).toEqual([false, true, true, true])
  for (const rowHeight of [22, 28, 36]) {
    const paths = graphRowPaths(rows, false, rowHeight)
    for (const [index, row] of rows.slice(0, -1).entries()) {
      const path = paths.find((item) => item.id === `edge:${row.commit.sha}:0`)

      expect(path).toMatchObject({
        fromSha: row.commit.sha,
        toSha: rows[index + 1].commit.sha,
        startLane: row.lane,
        endLane: rows[index + 1].lane,
        startY: (index + 0.5) * rowHeight,
        endY: (index + 1) * rowHeight,
      })
      expect(path?.d.match(/M/g)).toHaveLength(1)
      expect(path?.d).toContain(
        ` L ${graphLaneX(row.lane)} ${graphCoordinateForTest((index + 1) * rowHeight)}`,
      )
      const nextNodePath = paths.find(
        (item) => item.id === `incoming:${rows[index + 1].commit.sha}:${rows[index + 1].lane}`,
      )
      expect(nextNodePath?.startY).toBe(path?.endY)
      expect(nextNodePath?.endY).toBe((index + 1.5) * rowHeight)
    }
  }

  const ascending = layoutGitGraph([...commits].reverse(), true, false)
  expect(ascending.map((row) => row.lane)).toEqual([0, 0, 0, 0])
  expect(ascending.slice(0, -1).every((row) => row.incoming || row.edges.length > 0)).toBe(true)
  const ascendingPaths = graphRowPaths(ascending, true, 28)
  const tipPath = ascendingPaths.find((item) => item.id === 'edge:tip:0')
  expect(tipPath).toMatchObject({ fromSha: 'tip', toSha: 'parent-1', startLane: 0, endLane: 0 })
  expect(tipPath?.startY).toBe(3.5 * 28)
  expect(tipPath?.endY).toBe(3 * 28)
  const parentNodePath = ascendingPaths.find((item) => item.id === 'incoming:parent-1:0')
  expect(parentNodePath?.startY).toBe(tipPath?.endY)
  expect(parentNodePath?.endY).toBe(2.5 * 28)
})

it('keeps date-ordered branches on their lanes and joins them at shared ancestry', () => {
  const commits = [commit('side-tip', ['root']), commit('head', ['root']), commit('root', [])]
  const newest = layoutGitGraph(commits, false, false)
  const row = (sha: string) => newest.find((item) => item.commit.sha === sha)!

  expect(row('side-tip').lane).toBe(0)
  expect(row('head').lane).toBe(1)
  expect(row('root').lane).toBe(0)
  expect(row('head').edges.filter((edge) => edge.fromNode)).toContainEqual({
    from: 1,
    to: 1,
    colorLane: 1,
    dashed: false,
    toSha: 'root',
    fromNode: true,
  })
  expect(row('root').incoming).toBe(true)
  expect(row('root').incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
  const paths = graphRowPaths(newest, false, 28)
  const sidePath = paths.find((path) => path.id === 'edge:side-tip:0')
  expect(sidePath).toMatchObject({
    fromSha: 'side-tip',
    toSha: 'root',
    startLane: row('side-tip').lane,
    endY: 28,
  })
  expect(sidePath?.d.match(/M/g)).toHaveLength(1)
  expect(paths.find((path) => path.id === 'edge:head:0')).toMatchObject({
    startLane: row('head').lane,
    endLane: row('head').lane,
    startY: 42,
    endY: 56,
  })
  expect(paths.find((path) => path.id === 'incoming:root:0')).toMatchObject({
    startLane: 0,
    endLane: row('root').lane,
    startY: 56,
    endY: 70,
  })

  const oldest = layoutGitGraph([...commits].reverse(), true, false)
  expect(new Map(oldest.map((item) => [item.commit.sha, item.lane]))).toEqual(
    new Map(newest.map((item) => [item.commit.sha, item.lane])),
  )
})

it('moves surviving paths left through one smooth connector when a lane ends', () => {
  const commits = [
    commit('head', ['main', 'short-side', 'long-side']),
    commit('short-side', []),
    commit('new-side', ['new-side-root']),
    commit('long-side', ['long-side-root']),
    commit('main', ['root']),
    commit('long-side-root', ['root']),
    commit('new-side-root', ['root']),
    commit('root', []),
  ]

  const newest = layoutGitGraph(commits, false, false)
  const oldest = layoutGitGraph([...commits].reverse(), true, false)
  const row = (sha: string) => newest.find((item) => item.commit.sha === sha)!
  const shortSide = row('short-side')
  const longSide = row('long-side')
  const newSide = row('new-side')
  const newSideRoot = row('new-side-root')

  expect(shortSide.lane).toBe(1)
  expect(longSide.lane).toBe(1)
  expect(longSide.colorLane).toBe(2)
  expect(newSide.lane).toBe(2)
  expect(newSide.colorLane).toBe(1)
  expect(newSideRoot.lane).toBe(2)
  expect(newSideRoot.colorLane).toBe(1)
  expect(Math.max(...newest.map((row) => row.width))).toBe(3)
  expect(shortSide.edges).toContainEqual({
    from: 2,
    to: 1,
    colorLane: 2,
    dashed: false,
  })
  expect(newSide.edges.filter((edge) => edge.fromNode)).toContainEqual({
    from: 2,
    to: 2,
    colorLane: 1,
    dashed: false,
    toSha: 'new-side-root',
    fromNode: true,
  })
  expect(newSide.edges.filter((edge) => !edge.fromNode)).toContainEqual({
    from: 1,
    to: 1,
    colorLane: 2,
    dashed: false,
  })
  const continuation = graphRowPaths(newest, false, 28).find(
    (path) => path.id.startsWith('through:short-side:') && path.startLane === 2,
  )!
  expect(continuation).toMatchObject({ startLane: 2, endLane: 1, colorLane: 2 })
  expect(continuation.d).toMatch(/ C /)
  expect(new Map(oldest.map((item) => [item.commit.sha, item.lane]))).toEqual(
    new Map(newest.map((item) => [item.commit.sha, item.lane])),
  )
})

it('compacts duplicate paths only at their shared commit and keeps later ancestry connected', () => {
  const commits = [
    commit('first-child', ['shared']),
    commit('second-child', ['shared']),
    commit('survivor-tip', ['survivor-parent']),
    commit('shared', ['root']),
    commit('root', []),
    commit('survivor-parent', ['survivor-root']),
    commit('survivor-root', []),
  ]
  const rows = layoutGitGraph(commits, false, false)
  const row = (sha: string) => rows.find((item) => item.commit.sha === sha)!
  const shared = row('shared')
  const root = row('root')
  const survivorParent = row('survivor-parent')
  const paths = graphRowPaths(rows, false, 28)
  const atShared = paths.find((path) => path.id === 'through:shared:2:0')!
  const atRoot = paths.find((path) => path.id === 'through:root:1:0')!

  expect(shared.lane).toBe(0)
  expect(shared.incomingEdges).toContainEqual({
    from: 1,
    to: 0,
    colorLane: 1,
    dashed: false,
    toNode: true,
  })
  expect(atShared).toMatchObject({ startLane: 2, endLane: 1, colorLane: 2 })
  expect(atShared.d).toMatch(/ C /)
  expect(root.lane).toBe(0)
  expect(atRoot).toMatchObject({ startLane: 1, endLane: 0, colorLane: 2 })
  expect(atRoot.d).toMatch(/ C /)
  expect(survivorParent.lane).toBe(0)
  expect(paths.every((path) => path.maxY - path.minY <= 28)).toBe(true)

  const oldest = layoutGitGraph([...commits].reverse(), true, false)
  expect(new Map(oldest.map((item) => [item.commit.sha, item.lane]))).toEqual(
    new Map(rows.map((item) => [item.commit.sha, item.lane])),
  )
})

it('reuses a trailing lane after every lane farther right has ended', () => {
  const rows = layoutGitGraph(
    [
      commit('head', ['main', 'short-side', 'long-side']),
      commit('short-side', []),
      commit('long-side', []),
      commit('new-side', ['new-root']),
      commit('main', ['root']),
      commit('new-root', ['root']),
      commit('root', []),
    ],
    false,
    false,
  )
  const row = (sha: string) => rows.find((item) => item.commit.sha === sha)!

  expect(row('new-side').lane).toBe(1)
  expect(row('new-root').lane).toBe(1)
})

it('keeps every edge segment within one row and carries each parent lane into its real node', () => {
  const scenarios = [
    {
      commits: [
        commit('merge', ['main', 'feature']),
        commit('main', ['base']),
        commit('feature', ['base']),
        commit('base', []),
      ],
    },
    {
      commits: [commit('side-tip', ['root']), commit('head', ['root']), commit('root', [])],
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
    },
  ]

  for (const scenario of scenarios) {
    for (const ascending of [false, true]) {
      const input = ascending ? [...scenario.commits].reverse() : scenario.commits
      const rows = layoutGitGraph(input, ascending, false)
      const rowBySha = new Map(rows.map((row) => [row.commit.sha, row]))
      const paths = graphRowPaths(rows, ascending, 28)
      const rowIndexBySha = new Map(rows.map((row, index) => [row.commit.sha, index]))

      expect(new Set(paths.map((path) => path.id)).size).toBe(paths.length)
      expect(paths.every((path) => path.maxY - path.minY <= 28)).toBe(true)
      for (const row of rows) {
        const parentEdges = row.edges.filter((edge) => edge.fromNode)
        expect(parentEdges).toHaveLength(row.commit.parents.length)
        for (const edge of row.edges.filter((item) => !item.fromNode)) {
          expect(
            paths.some(
              (path) =>
                path.id.startsWith(`through:${row.commit.sha}:${edge.from}:`) &&
                path.startLane === edge.from &&
                path.endLane === edge.to,
            ),
          ).toBe(true)
        }
        expect(row.incomingEdges.every((edge) => edge.toNode && edge.to === row.lane)).toBe(true)

        for (const [index, edge] of parentEdges.entries()) {
          expect(edge.from).toBe(row.lane)
          const sourceIndex = rowIndexBySha.get(row.commit.sha)!
          const path = paths.find((item) => item.id === `edge:${row.commit.sha}:${index}`)
          const exitY = (sourceIndex + (ascending ? 0 : 1)) * 28
          expect(path).toMatchObject({
            fromSha: row.commit.sha,
            toSha: row.commit.parents[index],
            startLane: row.lane,
            endLane: edge.to,
            startY: (sourceIndex + 0.5) * 28,
            endY: exitY,
          })
          const parent = rowBySha.get(row.commit.parents[index])
          if (!parent) continue
          const parentIndex = rowIndexBySha.get(parent.commit.sha)!
          expect(
            edge.to === parent.lane ||
              parent.incomingEdges.some(
                (incoming) => incoming.from === edge.to && incoming.to === parent.lane,
              ),
          ).toBe(true)
          const direction = Math.sign(parentIndex - sourceIndex)
          const route = [path!]
          let routeLane = edge.to
          for (
            let routeIndex = sourceIndex + direction;
            routeIndex !== parentIndex;
            routeIndex += direction
          ) {
            const intermediate = rows[routeIndex]
            const through = paths.find(
              (segment) =>
                segment.id.startsWith(`through:${intermediate.commit.sha}:`) &&
                segment.startLane === routeLane,
            )
            expect(through).toBeDefined()
            expect(through?.colorLane).toBe(edge.colorLane)
            route.push(through!)
            routeLane = through!.endLane
          }
          const parentArrival = paths.find(
            (segment) => segment.id === `incoming:${parent.commit.sha}:${routeLane}`,
          )
          expect(parentArrival).toBeDefined()
          expect(parentArrival?.endLane).toBe(parent.lane)
          route.push(parentArrival!)
          for (const [routeIndex, segment] of route.slice(0, -1).entries()) {
            expect(segment.endY).toBe(route[routeIndex + 1].startY)
            expect(segment.endLane).toBe(route[routeIndex + 1].startLane)
          }
        }
      }
    }
  }
})

it('keeps a 1000-commit merge history compact as ended paths free their columns', () => {
  const commits: GitGraphCommit[] = []
  for (let group = 0; group < 200; group++) {
    commits.push(
      commit(`merge-${group}`, [`main-${group}`, `side-${group}`]),
      commit(`main-${group}`, [`shared-${group}`]),
      commit(`side-${group}`, [`shared-${group}`]),
      commit(`shared-${group}`, [`settle-${group}`]),
      commit(`settle-${group}`, group < 199 ? [`merge-${group + 1}`] : []),
    )
  }

  const rows = layoutGitGraph(commits, false, false)
  const rowBySha = new Map(rows.map((row) => [row.commit.sha, row]))
  const paths = graphRowPaths(rows, false, 28)

  expect(rows).toHaveLength(1000)
  expect(new Set(rows.map((row) => row.commit.sha)).size).toBe(1000)
  expect(Math.max(...rows.map((row) => row.width))).toBe(2)
  expect(paths.every((path) => path.maxY - path.minY <= 28)).toBe(true)
  for (let group = 0; group < 200; group++) {
    const settled = rowBySha.get(`settle-${group}`)!
    expect(settled.lane).toBe(0)
    expect(settled.width).toBe(1)
    if (group < 199) {
      const nextFork = rowBySha.get(`merge-${group + 1}`)!
      expect(nextFork.lane).toBe(0)
      expect(nextFork.width).toBe(2)
    }
  }
  for (const row of rows) {
    const parentEdges = row.edges.filter((edge) => edge.fromNode)
    expect(parentEdges).toHaveLength(row.commit.parents.length)
    for (const [index, edge] of parentEdges.entries()) {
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
})

it('replays a 1000-plus-commit middle viewport from its lane seed in both date directions', () => {
  const commits: GitGraphCommit[] = []
  for (let group = 0; group < 300; group++) {
    commits.push(
      commit(`merge-${group}`, [`main-${group}`, `side-${group}`]),
      commit(`main-${group}`, [`shared-${group}`]),
      commit(`side-${group}`, [`shared-${group}`]),
      commit(`shared-${group}`, [`settle-${group}`]),
      commit(`settle-${group}`, group < 299 ? [`merge-${group + 1}`] : []),
    )
  }

  const full = layoutGitGraphWithState(commits, false, false)
  // Start at the second parent path after commit 1000, where an isolated page
  // cannot know that the merge row above opened a second active lane.
  const offset = 1001
  const pageSize = 200
  const pageCommits = commits.slice(offset, offset + pageSize)
  const prefix = layoutGitGraphWithState(commits.slice(0, offset), false, false)
  const restored = layoutGitGraphWithState(pageCommits, false, false, false, prefix.lanes)
  const isolated = layoutGitGraphWithState(pageCommits, false, false, true)

  expect(commits.length).toBeGreaterThan(1000)
  expect(full.rows[offset].width).toBe(2)
  expect(restored.rows).toEqual(full.rows.slice(offset, offset + pageSize))
  expect(isolated.rows[0].width).toBeLessThan(restored.rows[0].width)

  const fullAscending = layoutGitGraphWithState([...commits].reverse(), true, false)
  const ascendingPage = layoutGitGraphWithState(
    [...pageCommits].reverse(),
    true,
    false,
    false,
    prefix.lanes,
  )
  const ascendingOffset = commits.length - offset - pageSize
  expect(ascendingPage.rows).toEqual(
    fullAscending.rows.slice(ascendingOffset, ascendingOffset + pageSize),
  )
})

it('starts a bounded history page on its first resident lane and marks continuation', () => {
  const rows = layoutGitGraph(
    [commit('visible', ['older']), commit('older', [])],
    false,
    false,
    true,
  )
  expect(rows[0].lane).toBe(0)
  expect(rows[0].incoming).toBe(true)
  expect(rows[1].lane).toBe(0)
})
