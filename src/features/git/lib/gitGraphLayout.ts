import type { GitGraphCommit } from './ipc'
import graphLimits from './gitUiLimits.json'

type GraphEdge = {
  from: number
  to: number
  colorLane: number
  dashed: boolean
  toSha?: string
  working?: boolean
  overlayColorLanes?: number[]
  fromNode?: boolean
  toNode?: boolean
}
export type GraphLayoutRow = {
  commit: GitGraphCommit
  lane: number
  colorLane: number
  incoming: boolean
  incomingWorking?: boolean
  incomingOverlayColorLanes?: number[]
  incomingEdges: GraphEdge[]
  edges: GraphEdge[]
  width: number
  /** The commit needs a lane beyond the bounded graph area and cannot be drawn truthfully. */
  nodeOmitted?: boolean
}
type GraphLaneState = {
  sha: string
  colorLane: number
  overlayColorLanes?: number[]
  /** Reserves the baseline's position until a real path reaches this SHA. */
  reserved?: true
}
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
  overlay?: boolean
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
  truncated: boolean
}

export const GRAPH_MAX_LANES = graphLimits.graph.maxLanes
export const GRAPH_MAX_PARENTS_PER_COMMIT = graphLimits.graph.maxParentsPerCommit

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

function activateGraphLane(path: GraphLaneState) {
  if (!path.reserved) return path
  const { reserved: _reserved, ...active } = path
  return active
}

const graphCoordinate = (value: number) => String(Number(value.toFixed(3)))

function addGraphOverlayColor(colorLanes: number[], colorLane: number) {
  return colorLanes.includes(colorLane) ? colorLanes : [...colorLanes, colorLane]
}

function pushGraphPathAndOverlays(
  paths: GraphLinePath[],
  path: GraphLinePath,
  overlayColorLanes: number[] | undefined,
) {
  paths.push(path)
  for (const colorLane of overlayColorLanes ?? []) {
    paths.push({
      ...path,
      id: `overlay:${path.id}:${colorLane}`,
      colorLane,
      working: false,
      overlay: true,
    })
  }
}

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
        pushGraphPathAndOverlays(
          paths,
          {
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
          },
          undefined,
        )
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
        toSha: edge.toSha ?? row.commit.parents[parentIndex],
      })
    }

    for (const [edgeIndex, edge] of row.edges.filter((item) => !item.fromNode).entries()) {
      const startY = ascending ? bottomY : topY
      const endY = ascending ? topY : bottomY
      pushGraphPathAndOverlays(
        paths,
        {
          id: `through:${row.commit.sha}:${edge.from}:${edgeIndex}`,
          colorLane: edge.colorLane,
          dashed: edge.dashed,
          d: graphTransitionPath(edge.from, edge.to, startY, endY),
          minY: Math.min(startY, endY),
          maxY: Math.max(startY, endY),
          working: edge.working ?? false,
          startLane: edge.from,
          endLane: edge.to,
          startY,
          endY,
        },
        edge.overlayColorLanes,
      )
    }

    if (row.incoming) {
      pushGraphPathAndOverlays(
        paths,
        {
          id: `incoming:${row.commit.sha}:${row.lane}`,
          colorLane: row.colorLane,
          dashed: false,
          d: graphTransitionPath(row.lane, row.lane, entryY, centerY),
          minY: Math.min(entryY, centerY),
          maxY: Math.max(entryY, centerY),
          working: row.incomingWorking ?? false,
          startLane: row.lane,
          endLane: row.lane,
          startY: entryY,
          endY: centerY,
          toSha: row.commit.sha,
        },
        row.incomingOverlayColorLanes,
      )
    }

    for (const edge of row.incomingEdges) {
      pushGraphPathAndOverlays(
        paths,
        {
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
        },
        edge.overlayColorLanes,
      )
    }
  }

  return pathsByRow
}

/** Select visible paths, then keep the muted working route below colored graph paths. */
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
  if (includeWorkingConnector && firstRow !== 0 && pathsByRow[0]) {
    for (const path of pathsByRow[0]) {
      if (path.working && path.maxY >= visibleTop && path.minY <= visibleBottom) paths.push(path)
    }
  }

  // Keep the muted working route as an underlay. Colored Git paths retain the
  // graph's stable row/path order and cover it only where their geometry meets.
  const workingPaths: GraphLinePath[] = []
  const coloredPaths: GraphLinePath[] = []
  const overlayPaths: GraphLinePath[] = []
  for (const path of paths) {
    if (path.working) workingPaths.push(path)
    else if (path.overlay) overlayPaths.push(path)
    else coloredPaths.push(path)
  }
  return [...workingPaths, ...coloredPaths, ...overlayPaths]
}

/** Only the bounded resident pages are laid out. Unknown parents continue beyond the viewport. */
export function layoutGitGraphWithState(
  commits: GitGraphCommit[],
  ascending: boolean,
  filtered: boolean,
  continuation = false,
  initialLanes: GraphLaneSlots = [],
  baselineSha = '',
  initialTruncated = false,
): GraphLayoutState {
  const workingCommit = commits.find((commit) => commit.sha === '*')
  const history = commits.filter((commit) => commit.sha !== '*')
  const ordered = ascending ? [...history].reverse() : history
  const baseline = baselineSha || workingCommit?.parents[0] || ''
  // Unfiltered pages may not include a valid baseline yet because date-order
  // can place many newer side commits first. Search results are a partial view:
  // reserve their baseline only when that exact commit is present.
  const hasBaseline = Boolean(
    baseline &&
    history.length > 0 &&
    (!filtered || history.some((commit) => commit.sha === baseline)),
  )
  let truncated = initialTruncated || initialLanes.length > GRAPH_MAX_LANES
  let lanes = [...initialLanes].slice(0, GRAPH_MAX_LANES)
  // SourceTree keeps the checked-out (or scoped) baseline on the left edge.
  // Reserve that lane before visiting newer side-branch tips so they grow right.
  if (!continuation && lanes.length === 0 && hasBaseline) {
    lanes = [
      {
        sha: baseline,
        colorLane: 0,
        ...(workingCommit?.parents[0] === baseline ? {} : { reserved: true as const }),
      },
    ]
  }
  const output: GraphLayoutRow[] = []
  const workingParentSha = workingCommit?.parents[0]
  for (const commit of ordered) {
    const before = [...lanes]
    const incomingLanes = before.flatMap((path, index) => (path?.sha === commit.sha ? [index] : []))
    const lane = incomingLanes[0] ?? firstOpenGraphLane(before)
    const workingTrackLane = workingParentSha
      ? before.findIndex((path) => path?.sha === workingParentSha)
      : -1
    if (lane >= GRAPH_MAX_LANES) {
      // Preserve existing paths through this row. Reusing an occupied lane for
      // an unrelated commit would invent ancestry, so omit its node and edges.
      truncated = true
      const edges: GraphEdge[] = before.flatMap((path, from) =>
        path && !path.reserved
          ? [
              {
                from,
                to: from,
                colorLane: path.colorLane,
                dashed: false,
                ...(path.overlayColorLanes?.length
                  ? { overlayColorLanes: path.overlayColorLanes }
                  : {}),
                ...(from === workingTrackLane ? { working: true } : {}),
              },
            ]
          : [],
      )
      output.push({
        commit,
        lane: GRAPH_MAX_LANES,
        colorLane: 0,
        incoming: false,
        incomingEdges: [],
        edges,
        width: Math.max(1, before.length),
        nodeOmitted: true,
      })
      continue
    }
    const colorLane = before[lane]?.colorLane ?? nextGraphColorLane(before)
    // Follow the lane carrying the real HEAD SHA; lane numbers can change when
    // paths compact, and other lanes must keep their own colors.
    const hasEarlierTrack = output.length > 0 || initialLanes.some(Boolean)
    const startsAtWorkingTree = workingParentSha === commit.sha
    const incomingWorking = startsAtWorkingTree && lane === workingTrackLane
    const incoming =
      (incomingLanes.includes(lane) &&
        !before[lane]?.reserved &&
        (hasEarlierTrack || startsAtWorkingTree)) ||
      (continuation && output.length === 0)
    const incomingEdges = incomingLanes.flatMap((from) => {
      const path = before[from]
      return from !== lane && path && !path.reserved
        ? [
            {
              from,
              to: lane,
              colorLane: path.colorLane,
              dashed: filtered,
              ...(path.overlayColorLanes?.length
                ? { overlayColorLanes: path.overlayColorLanes }
                : {}),
              toNode: true,
            },
          ]
        : []
    })
    const inheritedOverlayColorLanes = before[lane]?.overlayColorLanes ?? []
    const incomingOverlayColorLanes =
      incoming && (inheritedOverlayColorLanes.length > 0 || incomingWorking)
        ? incomingEdges.reduce(
            (colors, edge) =>
              incomingWorking ? addGraphOverlayColor(colors, edge.colorLane) : colors,
            inheritedOverlayColorLanes,
          )
        : undefined
    const consumedLanes = new Set(incomingLanes)
    const next: (GraphLaneState | null)[] = [...before]
    for (const from of incomingLanes) next[from] = null
    const rawParentLanes: number[] = []
    if (commit.parentsTruncated || commit.parents.length > GRAPH_MAX_PARENTS_PER_COMMIT)
      truncated = true
    for (const [parentIndex, parent] of commit.parents
      .slice(0, GRAPH_MAX_PARENTS_PER_COMMIT)
      .entries()) {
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
      if (target >= GRAPH_MAX_LANES) {
        truncated = true
        rawParentLanes.push(-1)
        continue
      }
      const parentColorLane =
        next[target]?.colorLane ?? (parentIndex === 0 ? colorLane : nextGraphColorLane(next))
      if (!next[target]) next[target] = { sha: parent, colorLane: parentColorLane }
      else next[target] = activateGraphLane(next[target])
      if (parentIndex > 0 && matchingParentLane >= 0 && next[target]) {
        // Preserve the exact matched parent lane's original branch color.
        // The merge node may belong to another parent path and have a different color.
        next[target] = {
          ...next[target],
          overlayColorLanes: addGraphOverlayColor(
            next[target].overlayColorLanes ?? [],
            parentColorLane,
          ),
        }
      }
      rawParentLanes.push(target)
    }
    // Once paths reach a real commit node, release their lanes and compact the
    // remaining tracks in order. The lane map becomes a short row-local curve
    // for any surviving path that moves left into a released column.
    const { lanes: nextLanes, laneMap } = compactGraphLanes(next)
    const parentLanes = rawParentLanes.map((parentLane) =>
      parentLane < 0 ? -1 : (laneMap.get(parentLane) ?? parentLane),
    )
    const parentEdges: GraphEdge[] = rawParentLanes.flatMap((rawLane, parentIndex) => {
      if (rawLane < 0) return []
      return [
        {
          from: lane,
          to: parentLanes[parentIndex],
          colorLane: next[rawLane]!.colorLane,
          dashed: filtered,
          toSha: commit.parents[parentIndex],
          fromNode: true,
        },
      ]
    })
    const edges: GraphEdge[] = before.flatMap((path, from) => {
      if (!path || path.reserved) return []
      if (
        consumedLanes.has(from) ||
        !next[from] ||
        next[from].sha !== path.sha ||
        next[from].colorLane !== path.colorLane
      )
        return []
      const to = laneMap.get(from)
      return to === undefined
        ? []
        : [
            {
              from,
              to,
              colorLane: path.colorLane,
              dashed: false,
              ...(path.overlayColorLanes?.length
                ? { overlayColorLanes: path.overlayColorLanes }
                : {}),
              ...(from === workingTrackLane
                ? {
                    working: true,
                  }
                : {}),
            },
          ]
    })
    edges.push(...parentEdges)
    output.push({
      commit,
      lane,
      colorLane,
      incoming,
      ...(incomingWorking ? { incomingWorking: true } : {}),
      ...(incomingOverlayColorLanes?.length ? { incomingOverlayColorLanes } : {}),
      incomingEdges,
      edges,
      width: Math.max(
        before.reduce((width, path, index) => (path ? index + 1 : width), 0),
        nextLanes.length,
        lane + 1,
        1,
      ),
    })
    lanes = nextLanes.slice(0, GRAPH_MAX_LANES)
  }
  const rows = ascending ? output.reverse() : output
  if (!workingCommit) return { rows, lanes, truncated }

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
    truncated,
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
  initialTruncated = false,
): GraphLayoutRow[] {
  return layoutGitGraphWithState(
    commits,
    ascending,
    filtered,
    continuation,
    initialLanes,
    baselineSha,
    initialTruncated,
  ).rows
}

export function shouldConnectWorkingTreeRoute(input: {
  enabled: boolean
  searching: boolean
  ascending: boolean
  firstPageOffset: number | undefined
  head: string | undefined
  baseline: string | undefined
  firstPageCommits: GitGraphCommit[]
}) {
  return Boolean(
    input.enabled &&
    !input.searching &&
    !input.ascending &&
    input.firstPageOffset === 0 &&
    input.head &&
    (input.baseline === input.head ||
      input.firstPageCommits.some((commit) => commit.sha === input.head)),
  )
}
