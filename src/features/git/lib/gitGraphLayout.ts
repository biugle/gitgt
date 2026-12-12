import type { GitGraphCommit } from './ipc'

type GraphEdge = {
  from: number
  to: number
  colorLane: number
  dashed: boolean
  fromNode?: boolean
  toNode?: boolean
}
export type GraphLayoutRow = {
  commit: GitGraphCommit
  lane: number
  colorLane: number
  incoming: boolean
  incomingEdges: GraphEdge[]
  edges: GraphEdge[]
  width: number
}
type GraphLaneState = { sha: string; colorLane: number }
export type GraphLaneSlots = Array<GraphLaneState | null>

const GRAPH_LANE_CENTER = 22
export const GRAPH_LANE_WIDTH = 11
const GRAPH_COLUMN_MIN_WIDTH = 76
const GRAPH_COLUMN_PADDING = 31
const GRAPH_CURVE_CONTROL_RATIO = 0.38

export function graphLaneX(lane: number) {
  return GRAPH_LANE_CENTER + lane * GRAPH_LANE_WIDTH
}

export function graphColumnWidthForLanes(lanes: number) {
  return Math.max(
    GRAPH_COLUMN_MIN_WIDTH,
    Math.max(1, lanes) * GRAPH_LANE_WIDTH + GRAPH_COLUMN_PADDING,
  )
}

export function graphNodeCenterY(rowHeight: number) {
  return rowHeight / 2
}

export type GraphLinePath = {
  id: string
  colorLane: number
  dashed: boolean
  d: string
  minY: number
  maxY: number
  working: boolean
  startLane: number
  endLane: number
  startY: number
  endY: number
  fromSha?: string
  toSha?: string
}
export type GraphLayoutState = {
  rows: GraphLayoutRow[]
  lanes: GraphLaneSlots
}

function firstOpenGraphLane(lanes: GraphLaneSlots) {
  const openLane = lanes.indexOf(null)
  return openLane === -1 ? lanes.length : openLane
}

function compactGraphLanes(lanes: GraphLaneSlots) {
  const compacted: GraphLaneSlots = []
  const laneMap = new Map<number, number>()
  for (const [lane, path] of lanes.entries()) {
    if (!path) continue
    laneMap.set(lane, compacted.length)
    compacted.push(path)
  }
  return { lanes: compacted, laneMap }
}

const graphCoordinate = (value: number) => String(Number(value.toFixed(3)))

function nextGraphColorLane(lanes: (GraphLaneState | null)[]) {
  const used = new Set(lanes.flatMap((lane) => (lane ? [lane.colorLane] : [])))
  let colorLane = 0
  while (used.has(colorLane)) colorLane++
  return colorLane
}

function graphTransitionPath(from: number, to: number, startY: number, endY: number) {
  const startX = graphLaneX(from)
  const endX = graphLaneX(to)
  const start = graphCoordinate(startY)
  const end = graphCoordinate(endY)
  if (from === to || startY === endY) return `M ${startX} ${start} L ${endX} ${end}`

  // Keep the transition close to a straight chord, with vertical tangents where
  // it leaves and rejoins a lane. Every path in a fan-in uses the same curve.
  const deltaY = endY - startY
  const firstControlY = graphCoordinate(startY + deltaY * GRAPH_CURVE_CONTROL_RATIO)
  const secondControlY = graphCoordinate(startY + deltaY * (1 - GRAPH_CURVE_CONTROL_RATIO))
  return `M ${startX} ${start} C ${startX} ${firstControlY} ${endX} ${secondControlY} ${endX} ${end}`
}

/** Draws each row's active lanes and node connectors in one graph coordinate space. */
export function graphRowPaths(
  rows: GraphLayoutRow[],
  ascending: boolean,
  rowHeight: number,
): GraphLinePath[] {
  return graphRowPathsByRow(rows, ascending, rowHeight).flat()
}

/** Precompute paths by their source row so scrolling need not scan the whole resident history. */
export function graphRowPathsByRow(
  rows: GraphLayoutRow[],
  ascending: boolean,
  rowHeight: number,
): GraphLinePath[][] {
  const pathsByRow: GraphLinePath[][] = rows.map(() => [])
  for (const [rowIndex, row] of rows.entries()) {
    const paths = pathsByRow[rowIndex]
    const topY = rowIndex * rowHeight
    const centerY = topY + graphNodeCenterY(rowHeight)
    const bottomY = topY + rowHeight
    const entryY = ascending ? bottomY : topY
    const exitY = ascending ? topY : bottomY
    const working = row.commit.sha === '*'

    if (working) {
      const connection = row.edges.find((edge) => edge.fromNode)
      if (connection) {
        const targetIndex = rows.findIndex(
          (candidate, index) => index > rowIndex && candidate.commit.sha === row.commit.parents[0],
        )
        const target = targetIndex > rowIndex ? rows[targetIndex] : undefined
        // Continue into the baseline at the next row boundary. The regular
        // lane segments carry that path to HEAD, avoiding a long diagonal from
        // the uncommitted marker across unrelated commits.
        const endY = bottomY
        const endLane = target?.lane ?? connection.to
        paths.push({
          id: `edge:${row.commit.sha}:0`,
          colorLane: row.colorLane,
          dashed: false,
          d: graphTransitionPath(row.lane, endLane, centerY, endY),
          minY: Math.min(centerY, endY),
          maxY: Math.max(centerY, endY),
          working: true,
          startLane: row.lane,
          endLane,
          startY: centerY,
          endY,
          fromSha: row.commit.sha,
          toSha: row.commit.parents[0],
        })
      }
      continue
    }

    for (const [parentIndex, edge] of row.edges.filter((item) => item.fromNode).entries()) {
      paths.push({
        id: `edge:${row.commit.sha}:${parentIndex}`,
        colorLane: edge.colorLane,
        dashed: edge.dashed,
        d: graphTransitionPath(edge.from, edge.to, centerY, exitY),
        minY: Math.min(centerY, exitY),
        maxY: Math.max(centerY, exitY),
        working,
        startLane: edge.from,
        endLane: edge.to,
        startY: centerY,
        endY: exitY,
        fromSha: row.commit.sha,
        toSha: row.commit.parents[parentIndex],
      })
    }

    for (const [edgeIndex, edge] of row.edges.filter((item) => !item.fromNode).entries()) {
      const startY = ascending ? bottomY : topY
      const endY = ascending ? topY : bottomY
      paths.push({
        id: `through:${row.commit.sha}:${edge.from}:${edgeIndex}`,
        colorLane: edge.colorLane,
        dashed: edge.dashed,
        d: graphTransitionPath(edge.from, edge.to, startY, endY),
        minY: Math.min(startY, endY),
        maxY: Math.max(startY, endY),
        working: false,
        startLane: edge.from,
        endLane: edge.to,
        startY,
        endY,
      })
    }

    if (row.incoming) {
      paths.push({
        id: `incoming:${row.commit.sha}:${row.lane}`,
        colorLane: row.colorLane,
        dashed: false,
        d: graphTransitionPath(row.lane, row.lane, entryY, centerY),
        minY: Math.min(entryY, centerY),
        maxY: Math.max(entryY, centerY),
        working: false,
        startLane: row.lane,
        endLane: row.lane,
        startY: entryY,
        endY: centerY,
        toSha: row.commit.sha,
      })
    }

    for (const edge of row.incomingEdges) {
      paths.push({
        id: `incoming:${row.commit.sha}:${edge.from}`,
        colorLane: edge.colorLane,
        dashed: edge.dashed,
        d: graphTransitionPath(edge.from, edge.to, entryY, centerY),
        minY: Math.min(entryY, centerY),
        maxY: Math.max(entryY, centerY),
        working: false,
        startLane: edge.from,
        endLane: edge.to,
        startY: entryY,
        endY: centerY,
        toSha: row.commit.sha,
      })
    }
  }

  return pathsByRow
}

/** Include only visible rows plus their boundary segments and any working-to-HEAD connector. */
export function graphVisiblePaths(
  pathsByRow: GraphLinePath[][],
  visibleStart: number,
  visibleEnd: number,
  rowHeight: number,
  includeWorkingConnector: boolean,
): GraphLinePath[] {
  const firstRow = Math.max(0, visibleStart - 1)
  const afterLastRow = Math.min(pathsByRow.length, visibleEnd + 1)
  const visibleTop = visibleStart * rowHeight
  const visibleBottom = visibleEnd * rowHeight
  const paths = pathsByRow
    .slice(firstRow, afterLastRow)
    .flat()
    .filter((path) => path.maxY >= visibleTop && path.minY <= visibleBottom)
  if (!includeWorkingConnector || firstRow === 0 || !pathsByRow[0]) return paths

  for (const path of pathsByRow[0]) {
    if (path.working && path.maxY >= visibleTop && path.minY <= visibleBottom) paths.push(path)
  }
  return paths
}

/** Only the bounded resident pages are laid out. Unknown parents continue beyond the viewport. */
export function layoutGitGraphWithState(
  commits: GitGraphCommit[],
  ascending: boolean,
  filtered: boolean,
  continuation = false,
  initialLanes: GraphLaneSlots = [],
  baselineSha = '',
): GraphLayoutState {
  const workingCommit = commits.find((commit) => commit.sha === '*')
  const history = commits.filter((commit) => commit.sha !== '*')
  const ordered = ascending ? [...history].reverse() : history
  let lanes = [...initialLanes].slice(0, 64)
  const baseline = baselineSha || workingCommit?.parents[0] || ''
  // SourceTree keeps the checked-out (or scoped) baseline on the left edge.
  // Reserve that lane before visiting newer side-branch tips so they grow right.
  if (!continuation && lanes.length === 0 && baseline) {
    lanes = [{ sha: baseline, colorLane: 0 }]
  }
  const output: GraphLayoutRow[] = []
  for (const commit of ordered) {
    const before = [...lanes]
    const incomingLanes = before.flatMap((path, index) => (path?.sha === commit.sha ? [index] : []))
    const lane = incomingLanes[0] ?? firstOpenGraphLane(before)
    const colorLane = before[lane]?.colorLane ?? nextGraphColorLane(before)
    const incoming = incomingLanes.includes(lane) || (continuation && output.length === 0)
    const incomingEdges = incomingLanes.flatMap((from) => {
      const path = before[from]
      return from !== lane && path
        ? [
            {
              from,
              to: lane,
              colorLane: path.colorLane,
              dashed: filtered,
              toNode: true,
            },
          ]
        : []
    })
    const consumedLanes = new Set(incomingLanes)
    const next: (GraphLaneState | null)[] = [...before]
    for (const from of incomingLanes) next[from] = null
    const rawParentLanes: number[] = []
    for (const [parentIndex, parent] of commit.parents.entries()) {
      // Keep the first parent on the node's lane. A merge's additional parent
      // rejoins the leftmost active lane already tracking that exact SHA, as
      // SourceTree does; only an untracked parent needs a new lane.
      const matchingParentLane =
        parentIndex === 0 ? -1 : next.findIndex((path) => path?.sha === parent)
      const target =
        parentIndex === 0
          ? lane
          : matchingParentLane >= 0
            ? matchingParentLane
            : firstOpenGraphLane(next)
      const parentColorLane =
        next[target]?.colorLane ?? (parentIndex === 0 ? colorLane : nextGraphColorLane(next))
      if (!next[target]) next[target] = { sha: parent, colorLane: parentColorLane }
      rawParentLanes.push(target)
    }
    // Once paths reach a real commit node, release their lanes and compact the
    // remaining tracks in order. The lane map becomes a short row-local curve
    // for any surviving path that moves left into a released column.
    const { lanes: nextLanes, laneMap } = compactGraphLanes(next)
    const parentLanes = rawParentLanes.map((parentLane) => laneMap.get(parentLane) ?? parentLane)
    const parentEdges: GraphEdge[] = commit.parents.map((_parent, parentIndex) => {
      const rawLane = rawParentLanes[parentIndex]
      return {
        from: lane,
        to: parentLanes[parentIndex],
        colorLane: next[rawLane]!.colorLane,
        dashed: filtered,
        fromNode: true,
      }
    })
    const edges: GraphEdge[] = before.flatMap((path, from) => {
      if (!path) return []
      if (consumedLanes.has(from) || next[from] !== path) return []
      const to = laneMap.get(from)
      return to === undefined ? [] : [{ from, to, colorLane: path.colorLane, dashed: false }]
    })
    edges.push(...parentEdges)
    output.push({
      commit,
      lane,
      colorLane,
      incoming,
      incomingEdges,
      edges,
      width: Math.max(
        before.reduce((width, path, index) => (path ? index + 1 : width), 0),
        nextLanes.length,
        lane + 1,
        1,
      ),
    })
    lanes = nextLanes.slice(0, 64)
  }
  const rows = ascending ? output.reverse() : output
  if (!workingCommit) return { rows, lanes }

  const headRow = rows.find((row) => row.commit.sha === workingCommit.parents[0])
  // SourceTree starts the working-tree marker at the leftmost graph lane; the
  // baseline lane above keeps its history aligned directly beneath it.
  const lane = 0
  return {
    rows: [
      {
        commit: workingCommit,
        lane,
        colorLane: headRow?.colorLane ?? 0,
        incoming: false,
        incomingEdges: [],
        edges: workingCommit.parents[0]
          ? [
              {
                from: lane,
                to: headRow?.lane ?? lane,
                colorLane: headRow?.colorLane ?? 0,
                dashed: false,
                fromNode: true,
              },
            ]
          : [],
        width: headRow?.width ?? Math.max(1, ...rows.map((row) => row.width)),
      },
      ...rows,
    ],
    lanes,
  }
}

/** Only the bounded resident pages are laid out. Unknown parents continue beyond the viewport. */
export function layoutGitGraph(
  commits: GitGraphCommit[],
  ascending: boolean,
  filtered: boolean,
  continuation = false,
  initialLanes: GraphLaneSlots = [],
  baselineSha = '',
): GraphLayoutRow[] {
  return layoutGitGraphWithState(
    commits,
    ascending,
    filtered,
    continuation,
    initialLanes,
    baselineSha,
  ).rows
}
