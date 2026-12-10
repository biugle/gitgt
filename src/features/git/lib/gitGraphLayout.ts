import type { GitGraphCommit } from './ipc'

type GraphEdge = {
  from: number
  to: number
  dashed: boolean
  fromNode?: boolean
  toNode?: boolean
}
export type GraphLayoutRow = {
  commit: GitGraphCommit
  lane: number
  incoming: boolean
  incomingEdges: GraphEdge[]
  edges: GraphEdge[]
  width: number
}

export const GRAPH_LANE_CENTER = 12
export const GRAPH_LANE_WIDTH = 12
const GRAPH_COLUMN_MIN_WIDTH = 76
const GRAPH_COLUMN_MAX_WIDTH = 240
const GRAPH_COLUMN_PADDING = 20
const GRAPH_ROW_OVERLAP = 1.5

export function graphLaneX(lane: number) {
  return GRAPH_LANE_CENTER + lane * GRAPH_LANE_WIDTH
}

export function graphColumnWidthForLanes(lanes: number) {
  return Math.max(
    GRAPH_COLUMN_MIN_WIDTH,
    Math.min(GRAPH_COLUMN_MAX_WIDTH, Math.max(1, lanes) * GRAPH_LANE_WIDTH + GRAPH_COLUMN_PADDING),
  )
}

export function graphNodeCenterY(rowHeight: number) {
  return rowHeight / 2
}

/** Each row has its own SVG, so connectors extend past the clipped row boundary. */
export function graphIncomingPath(lane: number, rowHeight: number) {
  return `M ${graphLaneX(lane)} ${-GRAPH_ROW_OVERLAP} V ${graphNodeCenterY(rowHeight)}`
}

export function graphEdgePath(edge: GraphEdge, rowHeight: number) {
  const center = graphNodeCenterY(rowHeight)
  const fromX = graphLaneX(edge.from)
  const toX = graphLaneX(edge.to)
  if (edge.toNode) {
    const start = -GRAPH_ROW_OVERLAP
    const bend = start + (center - start) / 2
    return `M ${fromX} ${start} C ${fromX} ${bend} ${toX} ${bend} ${toX} ${center}`
  }
  const start = edge.fromNode ? center : -GRAPH_ROW_OVERLAP
  const end = rowHeight + GRAPH_ROW_OVERLAP
  const bend = center + (end - center) / 2
  return `M ${fromX} ${start} L ${fromX} ${center} C ${fromX} ${bend} ${toX} ${bend} ${toX} ${end}`
}

function firstParentPath(commits: Map<string, GitGraphCommit>, start: string) {
  const path = new Set<string>()
  let sha = start
  while (sha && !path.has(sha)) {
    const commit = commits.get(sha)
    if (!commit) break
    path.add(sha)
    sha = commit.parents[0] ?? ''
  }
  return path
}
function nextLane(lanes: (string | null)[], start: number) {
  let rightmostActive = -1
  for (let lane = 0; lane < lanes.length; lane++) {
    if (lanes[lane]) rightmostActive = lane
  }
  return Math.max(start, rightmostActive + 1)
}
/** Only the bounded resident pages are laid out. Unknown parents continue beyond the viewport. */
export function layoutGitGraph(
  commits: GitGraphCommit[],
  ascending: boolean,
  filtered: boolean,
  continuation = false,
  preferredBaseline?: string,
): GraphLayoutRow[] {
  const ordered = ascending ? [...commits].reverse() : commits
  const bySha = new Map(ordered.map((commit) => [commit.sha, commit]))
  const anchored = Boolean(preferredBaseline && bySha.has(preferredBaseline))
  const mainline = anchored ? firstParentPath(bySha, preferredBaseline!) : new Set<string>()
  let lanes: (string | null)[] = []
  if (anchored) lanes[0] = null
  let baselineStarted = false
  const output: GraphLayoutRow[] = []
  for (const commit of ordered) {
    const before = [...lanes]
    const incomingLanes = before.flatMap((sha, index) => (sha === commit.sha ? [index] : []))
    let lane = incomingLanes[0] ?? -1
    const onMainline = anchored && mainline.has(commit.sha)
    if (onMainline) {
      if (commit.sha === preferredBaseline) baselineStarted = true
      if (before[0] === null || before[0] === commit.sha || incomingLanes.includes(0)) {
        lane = 0
      }
    }
    if (lane < 0) {
      if (anchored) lane = onMainline && before[0] == null ? 0 : nextLane(before, 1)
      else lane = nextLane(before, 0)
    }
    const incoming = incomingLanes.includes(lane) || (continuation && output.length === 0)
    const incomingEdges = incomingLanes
      .filter((from) => from !== lane)
      .map((from) => ({ from, to: lane, dashed: filtered, toNode: true }))
    const next = [...lanes]
    for (const inputLane of incomingLanes) next[inputLane] = null
    const parentEdges: GraphEdge[] = []
    for (let index = 0; index < commit.parents.length; index++) {
      const parent = commit.parents[index]
      let target = next.indexOf(parent)
      const parentOnMainline = anchored && mainline.has(parent)
      const followsMainline =
        parentOnMainline &&
        ((onMainline && index === 0) ||
          parent === preferredBaseline ||
          (baselineStarted && next[0] === null))
      if (followsMainline) {
        if (next[0] === null || next[0] === parent) {
          // Preserve other pending paths to the same commit. They converge at
          // that commit's node, rather than bending across an unrelated row.
          target = 0
        }
      }
      if (target < 0) {
        if (anchored) {
          target = index === 0 && lane > 0 && next[lane] === null ? lane : nextLane(next, 1)
        } else {
          target = index === 0 && next[lane] === null ? lane : nextLane(next, 0)
        }
      }
      next[target] = parent
      parentEdges.push({ from: lane, to: target, dashed: filtered, fromNode: true })
    }
    const consumedLanes = new Set(incomingLanes)
    const edges: GraphEdge[] = before.flatMap((sha, from) =>
      sha && !consumedLanes.has(from) ? [{ from, to: from, dashed: false }] : [],
    )
    edges.push(...parentEdges)
    while (next.length && next[next.length - 1] === null) next.pop()
    output.push({
      commit,
      lane,
      incoming,
      incomingEdges,
      edges,
      width: Math.max(before.length, next.length, 1),
    })
    lanes = next.slice(0, 64)
  }
  return ascending ? output.reverse() : output
}
