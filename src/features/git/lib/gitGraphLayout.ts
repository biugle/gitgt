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
  /** Keeps the dirty worktree's first-parent route identifiable across page seeds. */
  workingRoute?: true
  /** Records which checked-out HEAD this route belongs to as its lane advances. */
  workingRouteHead?: string
}
export type GraphLaneSlots = Array<GraphLaneState | null>

const GRAPH_LANE_CENTER = 22
export const GRAPH_LANE_WIDTH = 11
const GRAPH_COLUMN_MIN_WIDTH = 76
const GRAPH_COLUMN_PADDING = 31
const GRAPH_CURVE_CONTROL_RATIO = 0.38

export function graphLaneX(lane: number) {
  if (!Number.isInteger(lane) || lane < 0 || lane >= GRAPH_MAX_LANES)
    throw new RangeError('Invalid graph lane')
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

export function graphWorkingLane(lanes: GraphLaneSlots) {
  return lanes.findIndex((path) => path?.workingRoute)
}

export function graphHasWorkingRouteForHead(lanes: GraphLaneSlots, head: string | undefined) {
  return Boolean(
    head &&
    lanes.some(
      (path) =>
        path?.workingRoute &&
        (path.workingRouteHead === head || (!path.workingRouteHead && path.sha === head)),
    ),
  )
}

function activateGraphLane(path: GraphLaneState) {
  if (!path.reserved) return path
  const { reserved: _reserved, ...active } = path
  return active
}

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

// Each fan or compaction shares one vertical timebase. This preserves lane
// order at every height, even when different tracks move different distances.
function graphBendRatio(edges: GraphEdge[], height: number) {
  let bends = 0
  let span = 0
  for (const edge of edges) {
    if (edge.from === edge.to) continue
    bends++
    span = Math.max(span, Math.abs(edge.to - edge.from))
  }
  if (bends < 2) return GRAPH_CURVE_CONTROL_RATIO

  // Keep a soft shoulder (endpoint speed >= 0.66) while opening the middle:
  // at an eight-lane shift in compact rows this leaves a 2 px normal gap
  // between centerlines, including the existing 1.5 px stroke.
  const width = span * GRAPH_LANE_WIDTH
  return GRAPH_CURVE_CONTROL_RATIO - (0.16 * width) / (height + width)
}

// Consecutive left shifts are one sweep, not a stop at every row boundary.
// A lane at the cut identifies a unique continuing track; a parent edge or
// a change of color is not a continuation, even at the same x coordinate.
function graphSweep(row: GraphLayoutRow, next: GraphLayoutRow | undefined) {
  if (!next || row.edges.length < 2) return
  let moving: Map<number, GraphEdge> | undefined
  for (const edge of row.edges) {
    if (edge.fromNode || edge.from <= edge.to || edge.working) continue
    moving ??= new Map()
    moving.set(edge.to, edge)
  }
  if (!moving || moving.size < 2) return
  const sweep = new Map<number, number>()
  for (const edge of [...next.edges, ...next.incomingEdges]) {
    if (edge.fromNode || edge.working || edge.from <= edge.to) continue
    const previous = moving.get(edge.from)
    if (!previous || previous.colorLane !== edge.colorLane) continue
    // Common leftward speed, in pitches per row. An arrival spans half a row.
    const pitches = (edge.from - edge.to) * (edge.toNode ? 2 : 1)
    sweep.set(edge.from, Math.min(previous.from - previous.to, pitches))
  }
  return sweep.size >= 2 ? sweep : undefined
}

function graphHasCompactionContinuation(
  row: GraphLayoutRow | undefined,
  next: GraphLayoutRow | undefined,
) {
  if (!row || !next) return false
  const moving = new Map<number, GraphEdge>()
  for (const edge of row.edges) {
    if (edge.fromNode || edge.from <= edge.to || edge.working) continue
    moving.set(edge.to, edge)
  }
  if (!moving.size) return false
  return [...next.edges, ...next.incomingEdges].some((edge) => {
    if (edge.fromNode || edge.working || edge.from <= edge.to) return false
    const previous = moving.get(edge.from)
    return previous?.colorLane === edge.colorLane
  })
}

// A transfer uses only its own row and at most the next half-row.
// Only the paint cut moves; lanes stay logical row
// coordinates so paging, joins, overlays and hit testing use the same layout.
type GraphTransfer = {
  targets: Map<number, number>
  origins?: Map<number, number>
  align?: boolean
  radius?: number
  curveRatio?: number
}

const GRAPH_MIN_NORMAL_GAP = 2.01

// For symmetric vertical handles the maximum |dx/dy| occurs at t=1/2.
// Ordered endpoints stay at least one pitch apart at every common y.
function graphCubicFits(span: number, height: number, ratio: number) {
  const slope = (span * GRAPH_LANE_WIDTH) / (height * (1 - ratio))
  return GRAPH_LANE_WIDTH / Math.hypot(1, slope) > GRAPH_MIN_NORMAL_GAP
}

const graphFilletRadius = (height: number) => Math.min(2, height * 0.12)

// A node that both receives and emits side edges needs its own half-row on
// each side. Never borrow a cut from another node, a missing page or a branch.
function graphMixedCut(row: GraphLayoutRow, next: GraphLayoutRow | undefined) {
  if (
    !next ||
    row.commit.parents[0] !== next.commit.sha ||
    row.lane !== next.lane ||
    row.colorLane !== next.colorLane
  )
    return false
  return [row, next].every(
    (node) =>
      node.incoming &&
      !node.incomingWorking &&
      node.incomingEdges.length >= 2 &&
      node.edges.some((e) => e.fromNode && e.to !== node.lane) &&
      // Only the actual dot can obstruct a row-local path. A through line
      // whose endpoints flank the dot cannot use this direct profile.
      node.edges.every((e) => e.fromNode || (e.from - node.lane) * (e.to - node.lane) > 0),
  )
}

function graphBundleRadius(height: number, lanes: number) {
  const reach = 1.5 // lane pitches
  const fit = (height * reach) / (lanes + 2 * reach)
  return Math.round(Math.min(graphFilletRadius(height), Math.max(0.75, fit)) * 1000) / 1000
}

function graphIncomingCorridorsStayOrdered(row: GraphLayoutRow, throughEdges: GraphEdge[]) {
  const incoming = row.incomingEdges
  if (!incoming.length || !throughEdges.length) return true

  let minIncomingFrom = Infinity
  let maxIncomingFrom = -Infinity
  let minIncomingTo = Infinity
  let maxIncomingTo = -Infinity
  for (const edge of incoming) {
    minIncomingFrom = Math.min(minIncomingFrom, edge.from)
    maxIncomingFrom = Math.max(maxIncomingFrom, edge.from)
    minIncomingTo = Math.min(minIncomingTo, edge.to)
    maxIncomingTo = Math.max(maxIncomingTo, edge.to)
  }

  // Every through lane must stay on the same side of the entire incoming
  // bundle at both its source boundary and its row-center crossing.
  for (const edge of throughEdges) {
    const startSide = edge.from < minIncomingFrom ? -1 : edge.from > maxIncomingFrom ? 1 : 0
    if (!startSide) return false
    const center = (edge.from + edge.to) / 2
    const centerSide = center < minIncomingTo ? -1 : center > maxIncomingTo ? 1 : 0
    if (centerSide !== startSide) return false
  }
  return true
}

function graphUnobstructedFanRadius(row: GraphLayoutRow, height: number, startSpeeds: number[]) {
  const radius = graphFanRadius(row, height, startSpeeds)
  if (!radius) return

  // Share the bounded corridor-order check used by compaction; ambiguous
  // lane order keeps the established curve for the whole fan.
  if (
    !graphIncomingCorridorsStayOrdered(
      row,
      row.edges.filter((edge) => !edge.fromNode),
    )
  )
    return

  return Math.min(radius, GRAPH_PREFERRED_STRAIGHTENING_RADIUS)
}

function graphFanRadius(row: GraphLayoutRow, height: number, startSpeeds: number[]) {
  const incoming = row.incomingEdges
  if (
    row.nodeOmitted ||
    incoming.length < 2 ||
    incoming.some((edge) => edge.to !== row.lane || !edge.toNode) ||
    startSpeeds.length !== incoming.length ||
    new Set(incoming.map((edge) => edge.from)).size !== incoming.length
  )
    return

  const startSpeed = startSpeeds[0]
  if (startSpeeds.some((speed) => Math.abs(speed - startSpeed) > 1e-9)) return

  const span = Math.max(...incoming.map((edge) => Math.abs(edge.from - edge.to)))
  if (!span || height <= 0) return
  const radius = graphBundleRadius(height, span)
  if (!radius || height - 2 * radius <= 0) return

  // A shared entry slope and controls inside each source/target interval keep
  // the straight spans ordered and tangent to any preceding row segment.
  const handle = Math.round(radius * 1000)
  for (const edge of incoming) {
    const startX = graphLaneX(edge.from)
    const endX = graphLaneX(edge.to)
    const firstControlX = (startX * 1000 - Math.round(handle * startSpeed)) / 1000
    if (firstControlX < Math.min(startX, endX) || firstControlX > Math.max(startX, endX)) return
  }
  return radius
}

function graphIsolatedCompactionRadius(row: GraphLayoutRow, edges: GraphEdge[], rowHeight: number) {
  const tracks = edges.filter((edge) => !edge.fromNode)
  const moving = tracks.filter((edge) => edge.from !== edge.to)
  if (
    moving.length < 2 ||
    moving.some((edge) => edge.working || edge.to > edge.from) ||
    row.edges.some((edge) => edge.fromNode && edge.to !== row.lane)
  )
    return

  const shift = moving[0].from - moving[0].to
  if (shift < 1 || moving.some((edge) => edge.from - edge.to !== shift)) return

  // Incoming duplicate-SHA paths approach the node through the upper half of
  // this row. Retain curves where a through track crosses or touches them.
  if (!graphIncomingCorridorsStayOrdered(row, tracks)) return

  const ordered = [...tracks].sort((a, b) => a.from - b.from)
  for (const [index, edge] of ordered.entries()) {
    if (
      (index > 0 && (ordered[index - 1].from >= edge.from || ordered[index - 1].to >= edge.to)) ||
      (!row.nodeOmitted && (edge.from - row.lane) * (edge.to - row.lane) < 0)
    )
      return
  }

  const span = Math.max(...moving.map((edge) => edge.from - edge.to))
  const radius = graphBundleRadius(rowHeight, span)
  const straightHeight = rowHeight - 2 * radius
  if (straightHeight <= 0) return
  // Keep at least 2 px of normal centerline spacing, including serialization rounding.
  const normalGap = GRAPH_LANE_WIDTH / Math.hypot(1, (span * GRAPH_LANE_WIDTH) / straightHeight)
  if (normalGap <= GRAPH_MIN_NORMAL_GAP) return
  return Math.min(radius, GRAPH_PREFERRED_STRAIGHTENING_RADIUS)
}

function graphMixedRadius(row: GraphLayoutRow, rowHeight: number) {
  let span = 0
  for (const edge of row.incomingEdges) span = Math.max(span, edge.from - edge.to)
  for (const edge of row.edges) span = Math.max(span, Math.abs(edge.to - edge.from))
  return graphBundleRadius(rowHeight / 2, span)
}

// In a pair, each vertical segment ends on the same half-row boundary.
// A single radius gives every ray the same two Y tangencies; limiting
// r*D/(H-2r) to 1.5 pitches keeps a very wide fan from *looking* staggered.
// Allow half a stroke of softness on extreme spans, subject to the usual
// height cap. Use this same clock for matching through paths, so ordered
// neighbors cannot overtake one another just before the cut.
function graphJoinRadius(row: GraphLayoutRow, targets: Map<number, number>, rowHeight: number) {
  let upper = 0
  let lower = 0
  for (const edge of row.incomingEdges) upper = Math.max(upper, edge.from - edge.to)
  for (const [from, to] of targets) lower = Math.max(lower, from - to)
  const height = rowHeight / 2
  return Math.min(graphBundleRadius(height, upper), graphBundleRadius(3 * height, lower))
}

function graphTransfer(
  row: GraphLayoutRow,
  next: GraphLayoutRow | undefined,
  sweeping: boolean,
  rowHeight: number,
): GraphTransfer | undefined {
  if (!row.incomingEdges.length || row.edges.length < 2) return
  const targets = new Map<number, number>()
  const moved = new Map<number, GraphEdge>()
  const departures: GraphEdge[] = []
  let span = 0
  for (const edge of row.edges) {
    if (edge.from === edge.to) continue
    if (edge.fromNode) {
      departures.push(edge)
      continue
    }
    if (edge.working || edge.to <= row.lane || edge.to > edge.from) return
    targets.set(edge.from, edge.to)
    moved.set(edge.to, edge)
    span = Math.max(span, edge.from - edge.to)
  }
  if (!targets.size) return

  // When the survivors keep their new lanes in the next row, the incoming
  // fan and compaction can share one half-row even with interleaved arrivals.
  // Use one progress function: ordered survivors stay ordered, while each
  // terminating ray crosses only the tracks dictated by its endpoints.
  const nextNode = next && moved.get(next.lane)
  const reachesNextNode =
    next && next.incoming && !next.incomingWorking && nextNode?.colorLane === next.colorLane
  const compact =
    !sweeping &&
    next &&
    !next.nodeOmitted &&
    !next.incomingEdges.length &&
    next.edges.filter(
      (edge) =>
        !edge.fromNode &&
        edge.from === edge.to &&
        moved.get(edge.from)?.colorLane === edge.colorLane,
    ).length +
      Number(Boolean(reachesNextNode)) ===
      moved.size
  if (compact) {
    // Equal, contiguous paths can share a translated cubic within the same
    // half-row when their entire corridor is ordered and clear.
    const arrival = row.incomingEdges[0]
    if (
      row.incomingEdges.length === 1 &&
      row.incoming &&
      !row.incomingWorking &&
      arrival.from - arrival.to === span &&
      !departures.length &&
      [...targets].every(([from, to]) => from - to === span) &&
      Math.min(...targets.keys()) > arrival.from &&
      Math.max(...targets.keys()) - arrival.from === targets.size &&
      graphIncomingCorridorsStayOrdered(
        row,
        row.edges.filter((edge) => !edge.fromNode),
      )
    ) {
      const height = rowHeight / 2
      const curveRatio = graphBendRatio([arrival, ...moved.values()], height)
      if (graphCubicFits(span, height, curveRatio)) return { targets, align: true, curveRatio }
    }
    return { targets, align: true, radius: Math.min(1, graphJoinRadius(row, targets, rowHeight)) }
  }
  // One outer track can move left by one pitch, then join the adjacent
  // node by one more. Its logical lane is already the midpoint of a single
  // diagonal. Pair the pieces only when both arrivals and the vertical
  // track into the second node are present and unambiguous.
  if (
    next?.incoming &&
    row.incoming &&
    !row.incomingWorking &&
    !next.incomingWorking &&
    !next.nodeOmitted &&
    row.incomingEdges.length === 1 &&
    next.incomingEdges.length === 1 &&
    moved.size === 1 &&
    !departures.length &&
    next.edges.every((edge) => edge.from === edge.to)
  ) {
    const arrival = next.incomingEdges[0]
    const through = moved.get(arrival.from)
    if (
      through &&
      arrival.toNode &&
      arrival.to === next.lane &&
      through.colorLane === arrival.colorLane &&
      through.from === arrival.from + 1 &&
      arrival.from === next.lane + 1 &&
      row.incomingEdges[0].from === arrival.from &&
      row.edges.some(
        (edge) =>
          !edge.fromNode &&
          !edge.working &&
          edge.from === next.lane &&
          edge.to === next.lane &&
          edge.colorLane === next.colorLane,
      )
    ) {
      targets.set(through.from, arrival.to)
      return { targets, origins: new Map([[arrival.from, through.from]]) }
    }
  }
  if (row.incomingEdges.length < 2 || departures.length) return

  // Straight continuation was already considered above. If its lanes
  // cannot be confirmed, do not attempt a paired transfer into that row.
  const clearNext =
    next &&
    !next.nodeOmitted &&
    !Array.from(targets.values()).includes(next.lane) &&
    !next.incomingEdges.length &&
    next.edges.every((edge) => edge.from === edge.to)
  if (targets.size === 1 || clearNext) return
  if (!next || next.lane !== row.lane || !next.incoming || next.incomingWorking) {
    return !sweeping && span <= 3 ? { targets } : undefined
  }

  const origins = new Map<number, number>()
  for (const edge of [...next.edges, ...next.incomingEdges]) {
    if (edge.fromNode) {
      if (edge.from !== edge.to) return
      continue
    }
    const prior = moved.get(edge.from)
    if (!prior) {
      if (edge.from !== edge.to) return
      continue
    }
    if (
      edge.working ||
      prior.colorLane !== edge.colorLane ||
      edge.to > edge.from ||
      (!edge.toNode && edge.to <= row.lane)
    )
      return
    // A pair of successive compactions needs no intermediate elbow:
    // continue directly to the survivor's new lane or the real join.
    targets.set(prior.from, edge.to)
    origins.set(edge.from, prior.from)
  }
  if (origins.size !== targets.size) return
  // A narrow parallel packet beside a contiguous fan may finish at the
  // midpoint. Its targets are already the survivor lanes at this cut.
  if (
    next.lane === row.lane &&
    !next.incomingEdges.length &&
    span <= 3 &&
    row.incomingEdges.length === span &&
    row.incomingEdges.every((edge, i) => edge.from === row.lane + i + 1) &&
    row.edges.every((edge) => edge.from === edge.to || edge.from - edge.to === span)
  )
    return { targets, align: true }

  // On consecutive joins, use the same start line as the first fan but
  // keep the second join at its real node. Unpaired wide sweeps stay put.
  // A pair with disjoint incoming lanes can wait until the first dot to
  // start its second bundle. Keep the earlier common cut for interleaved
  // fans and when the shorter diagonal would squeeze neighboring tracks.
  const reach = Math.max(...Array.from(targets, ([from, to]) => from - to)) * GRAPH_LANE_WIDTH
  const lateGap =
    GRAPH_LANE_WIDTH / Math.hypot(1, reach / (rowHeight - 2 * graphFilletRadius(rowHeight)))
  const separated =
    Math.max(...row.incomingEdges.map((edge) => edge.from)) < Math.min(...targets.keys())
  const align =
    sweeping && next.incomingEdges.length >= 2 && !(separated && lateGap > GRAPH_MIN_NORMAL_GAP)
  const radius = align ? graphJoinRadius(row, targets, rowHeight) : undefined
  return { targets, origins, align, radius }
}

// Each family uses the same normalized progress: a short quadratic fillet,
// a real straight span, then the reflected fillet. At any scanline the
// gap is an interpolation of the endpoint gaps, so ordered tracks cannot
// swap. A fan enters its node before the longer transfer: its remaining
// x fraction falls faster, so it crosses only lanes that started to its left.
function graphTransferPath(
  from: number,
  to: number,
  startY: number,
  endY: number,
  part: 'start' | 'finish' | 'node' | 'short' | 'fan',
  align = false,
  sharedRadius?: number,
  curveRatio?: number,
) {
  const x = graphLaneX(from)
  const end = graphLaneX(to)
  const sign = Math.sign(endY - startY)
  const entering = part === 'finish' || part === 'node'
  const center = (startY + endY) / 2
  const begin = part === 'fan' || align ? startY : center
  const stop = part === 'finish' || (part === 'short' && align) ? center : endY
  if (curveRatio !== undefined) {
    const tail = stop === endY ? '' : ` L ${end} ${endY}`
    return graphTransitionPath(from, to, startY, stop, curveRatio) + tail
  }
  const rowHeight = Math.abs(endY - startY) * (part === 'node' ? 2 : 1)
  const h = part === 'short' ? Math.abs(stop - begin) : rowHeight * (align ? 1.5 : 1)
  const radius = sharedRadius ?? graphFilletRadius(h)
  const r = sign * radius
  // Round the shared displacement, not two absolute points on opposite
  // sides of the cut: half-thousandth ties must not introduce a third bend.
  const offset = Math.round(((end - x) * radius * 1000) / (h - 2 * radius)) / 1000
  const point = (x: number, y: number) =>
    `${Math.round(x * 1000) / 1000} ${Math.round(y * 1000) / 1000}`
  // A raised pair crosses the bucket cut one row into its shared
  // 1½-row span. Split the already-rounded straight segment there.
  const cut = align
    ? x + offset + ((end - x - 2 * offset) * (rowHeight - 2 * radius)) / (h - 4 * radius)
    : (x + end) / 2
  const stem = begin === startY ? '' : ` L ${point(x, begin)}`
  const lead = entering
    ? `M ${point(cut, startY)}`
    : `M ${point(x, startY)}${stem} Q ${point(x, begin + r)} ${point(x + offset, begin + 2 * r)}`
  if (part === 'start') return `${lead} L ${point(cut, endY)}`
  const tail = stop === endY ? '' : ` L ${point(end, endY)}`
  return `${lead} L ${point(end - offset, stop - 2 * r)} Q ${point(end, stop - r)} ${point(end, stop)}${tail}`
}

function graphTransitionPath(
  from: number,
  to: number,
  startY: number,
  endY: number,
  ratio = GRAPH_CURVE_CONTROL_RATIO,
  startSpeed = 0,
  endSpeed = 0,
  radius?: number,
) {
  const startX = graphLaneX(from)
  const endX = graphLaneX(to)
  const height = Math.abs(endY - startY)
  if (
    from === to ||
    !height ||
    (radius && startSpeed === endSpeed && Math.abs(startX - endX - startSpeed * height) < 1e-9)
  )
    return `M ${startX} ${startY} L ${endX} ${endY}`

  // Round a single magnitude at serialization. Rounding the two controls
  // separately can break symmetry by 0.001 px at a half-thousandth tie.
  const handle = Math.round((radius ?? height * ratio) * 1000)
  const sign = startY < endY ? 1 : -1
  const firstControlY = (startY * 1000 + sign * handle) / 1000
  const secondControlY = (endY * 1000 - sign * handle) / 1000
  const firstControlX = (startX * 1000 - Math.round(handle * startSpeed)) / 1000
  const secondControlX = (endX * 1000 + Math.round(handle * endSpeed)) / 1000
  if (radius) {
    // The two fillet controls determine the straight line. Trim it by one
    // handle at each end; the resulting Q-L-Q is tangent even at a moving cut.
    const offset = Math.round(((secondControlX - firstControlX) * handle) / (height - 2 * radius))
    const x1 = (Math.round(firstControlX * 1000) + offset) / 1000
    const x2 = (Math.round(secondControlX * 1000) - offset) / 1000
    const y1 = (startY * 1000 + sign * 2 * handle) / 1000
    const y2 = (endY * 1000 - sign * 2 * handle) / 1000
    return `M ${startX} ${startY} Q ${firstControlX} ${firstControlY} ${x1} ${y1} L ${x2} ${y2} Q ${secondControlX} ${secondControlY} ${endX} ${endY}`
  }
  return `M ${startX} ${startY} C ${firstControlX} ${firstControlY} ${secondControlX} ${secondControlY} ${endX} ${endY}`
}

type GraphTransitionSpec = {
  from: number
  to: number
  startY: number
  endY: number
  ratio: number
  startSpeed: number
  endSpeed: number
  radius?: number
}

type GraphStraighteningCandidate = {
  routeIndex: number
  radius: number
  bundleKey?: string
  avoidNode?: true
  rejectSharedStart?: true
}

// Prefer a near-linear shoulder; clearance checks can still select a wider
// shared radius when a row needs extra room around neighboring paths.
const GRAPH_PREFERRED_STRAIGHTENING_RADIUS = 0.5

function graphStraighteningRadiusChoices(maxRadius: number) {
  const max = Math.round(maxRadius * 1000) / 1000
  const min = Math.min(GRAPH_PREFERRED_STRAIGHTENING_RADIUS, max)
  const middle = Math.round(((min + max) / 2) * 1000) / 1000
  return [...new Set([min, middle, max])]
}

type GraphPoint = { x: number; y: number }
type GraphTransitionTrace = { minY: number; maxY: number; step: number; x: number[] }

const graphTransitionTraceCache = new WeakMap<GraphTransitionSpec, GraphTransitionTrace>()

function graphPointOnQuadraticAtY(
  start: GraphPoint,
  control: GraphPoint,
  end: GraphPoint,
  y: number,
) {
  const direction = Math.sign(end.y - start.y)
  let low = 0
  let high = 1
  for (let iteration = 0; iteration < 16; iteration++) {
    const t = (low + high) / 2
    const inverse = 1 - t
    const pointY = inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y
    if (direction * (pointY - y) < 0) low = t
    else high = t
  }
  const t = (low + high) / 2
  const inverse = 1 - t
  return inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x
}

function graphPointOnCubicAtY(
  start: GraphPoint,
  first: GraphPoint,
  second: GraphPoint,
  end: GraphPoint,
  y: number,
) {
  const direction = Math.sign(end.y - start.y)
  let low = 0
  let high = 1
  for (let iteration = 0; iteration < 16; iteration++) {
    const t = (low + high) / 2
    const inverse = 1 - t
    const pointY =
      inverse ** 3 * start.y +
      3 * inverse * inverse * t * first.y +
      3 * inverse * t * t * second.y +
      t ** 3 * end.y
    if (direction * (pointY - y) < 0) low = t
    else high = t
  }
  const t = (low + high) / 2
  const inverse = 1 - t
  return (
    inverse ** 3 * start.x +
    3 * inverse * inverse * t * first.x +
    3 * inverse * t * t * second.x +
    t ** 3 * end.x
  )
}

/** Evaluate the same monotone line, quadratic or cubic profile used by graphTransitionPath. */
function graphTransitionXAtY(route: GraphTransitionSpec, y: number) {
  const startX = graphLaneX(route.from)
  const endX = graphLaneX(route.to)
  const height = Math.abs(route.endY - route.startY)
  if (route.from === route.to || !height) {
    if (route.endY === route.startY) return startX + (endX - startX) * 0.5
    return startX + ((endX - startX) * (y - route.startY)) / (route.endY - route.startY)
  }

  const sign = route.startY < route.endY ? 1 : -1
  if (route.radius && Math.abs(startX - endX - route.startSpeed * height) < 1e-9) {
    return startX + ((endX - startX) * (y - route.startY)) / (route.endY - route.startY)
  }

  if (route.radius) {
    const handle = Math.round(route.radius * 1000)
    const firstControlX = (startX * 1000 - Math.round(handle * route.startSpeed)) / 1000
    const secondControlX = (endX * 1000 + Math.round(handle * route.endSpeed)) / 1000
    const firstControlY = (route.startY * 1000 + sign * handle) / 1000
    const secondControlY = (route.endY * 1000 - sign * handle) / 1000
    const offset = Math.round(
      ((secondControlX - firstControlX) * handle) / (height - 2 * route.radius),
    )
    const firstEnd = {
      x: (Math.round(firstControlX * 1000) + offset) / 1000,
      y: (route.startY * 1000 + sign * 2 * handle) / 1000,
    }
    const secondStart = {
      x: (Math.round(secondControlX * 1000) - offset) / 1000,
      y: (route.endY * 1000 - sign * 2 * handle) / 1000,
    }
    const control = { x: firstControlX, y: firstControlY }
    const secondControl = { x: secondControlX, y: secondControlY }
    const progress = sign * (y - route.startY)
    if (progress <= 2 * route.radius) {
      return graphPointOnQuadraticAtY({ x: startX, y: route.startY }, control, firstEnd, y)
    }
    if (progress <= height - 2 * route.radius) {
      return (
        firstEnd.x +
        ((secondStart.x - firstEnd.x) * (y - firstEnd.y)) / (secondStart.y - firstEnd.y)
      )
    }
    return graphPointOnQuadraticAtY(secondStart, secondControl, { x: endX, y: route.endY }, y)
  }

  const handle = Math.round(height * route.ratio * 1000)
  const first = {
    x: (startX * 1000 - Math.round(handle * route.startSpeed)) / 1000,
    y: (route.startY * 1000 + sign * handle) / 1000,
  }
  const second = {
    x: (endX * 1000 + Math.round(handle * route.endSpeed)) / 1000,
    y: (route.endY * 1000 - sign * handle) / 1000,
  }
  return graphPointOnCubicAtY(
    { x: startX, y: route.startY },
    first,
    second,
    { x: endX, y: route.endY },
    y,
  )
}

function graphTransitionTrace(route: GraphTransitionSpec) {
  const cached = graphTransitionTraceCache.get(route)
  if (cached) return cached

  const minY = Math.min(route.startY, route.endY)
  const maxY = Math.max(route.startY, route.endY)
  const step = (maxY - minY) / 32
  const trace = {
    minY,
    maxY,
    step,
    x: Array.from({ length: 33 }, (_, index) => graphTransitionXAtY(route, minY + step * index)),
  }
  graphTransitionTraceCache.set(route, trace)
  return trace
}

function graphTransitionTraceXAtY(route: GraphTransitionSpec, y: number) {
  const trace = graphTransitionTrace(route)
  if (!trace.step) return trace.x[0]
  const position = Math.max(0, Math.min(32, (y - trace.minY) / trace.step))
  const lower = Math.floor(position)
  const upper = Math.min(32, lower + 1)
  const mix = position - lower
  return trace.x[lower] + (trace.x[upper] - trace.x[lower]) * mix
}

function graphTransitionProfilesHaveClearance(
  a: GraphTransitionSpec,
  b: GraphTransitionSpec,
  allowRequiredCrossing = false,
) {
  const aStartX = graphLaneX(a.from)
  const aEndX = graphLaneX(a.to)
  const bStartX = graphLaneX(b.from)
  const bEndX = graphLaneX(b.to)
  const sharesStart = a.startY === b.startY && Math.abs(aStartX - bStartX) < 1e-6
  const sharesEnd = a.endY === b.endY && Math.abs(aEndX - bEndX) < 1e-6
  if (sharesStart && sharesEnd) return false

  const low = Math.max(Math.min(a.startY, a.endY), Math.min(b.startY, b.endY))
  const high = Math.min(Math.max(a.startY, a.endY), Math.max(b.startY, b.endY))
  if (high - low <= 1e-6) return true

  const samples = 32
  const ys = Array.from(
    { length: samples + 1 },
    (_, index) => low + ((high - low) * index) / samples,
  )
  const differences = ys.map((y) => graphTransitionXAtY(a, y) - graphTransitionXAtY(b, y))
  const requiredCrossing = allowRequiredCrossing && differences[0] * differences[samples] < 0
  let previousSide = 0
  let previousIndex = -1
  let crossings = 0
  let crossingY = 0
  for (let index = 0; index <= samples; index++) {
    const y = ys[index]
    const difference = differences[index]
    const atSharedEndpoint =
      (sharesStart && Math.abs(y - a.startY) < 1e-6) || (sharesEnd && Math.abs(y - a.endY) < 1e-6)
    if (Math.abs(difference) < 1e-3) {
      if (atSharedEndpoint) continue
      if (!requiredCrossing) return false
      continue
    }

    const side = Math.sign(difference)
    if (previousSide && side !== previousSide) {
      crossings++
      crossingY = (ys[previousIndex] + y) / 2
      if (!requiredCrossing || crossings > 1) return false
    }
    previousSide = side
    previousIndex = index
  }

  if (requiredCrossing) {
    if (crossings !== 1) return false
    const delta = Math.max(0.05, Math.min((high - low) / samples / 2, (high - low) / 4))
    const before = Math.max(low, crossingY - delta)
    const after = Math.min(high, crossingY + delta)
    if (after <= before) return false
    const aSlope =
      (graphTransitionXAtY(a, after) - graphTransitionXAtY(a, before)) / (after - before)
    const bSlope =
      (graphTransitionXAtY(b, after) - graphTransitionXAtY(b, before)) / (after - before)
    if (Math.abs(Math.atan(aSlope) - Math.atan(bSlope)) < 0.12) return false
  }

  const nearCrossingWindow = ((high - low) / samples) * 1.5
  for (let index = 0; index <= samples; index++) {
    const y = ys[index]
    const difference = differences[index]
    const atSharedEndpoint =
      (sharesStart && Math.abs(y - a.startY) < 1e-6) || (sharesEnd && Math.abs(y - a.endY) < 1e-6)
    if (Math.abs(difference) < 1e-3) {
      if (atSharedEndpoint) continue
      if (requiredCrossing && Math.abs(y - crossingY) <= nearCrossingWindow) continue
      return false
    }

    if (!sharesStart && !sharesEnd) {
      const aStep = graphTransitionTrace(a).step
      const bStep = graphTransitionTrace(b).step
      const delta = Math.min(aStep, bStep) / 2
      const aLow = Math.max(Math.min(a.startY, a.endY), y - delta)
      const aHigh = Math.min(Math.max(a.startY, a.endY), y + delta)
      const bLow = Math.max(Math.min(b.startY, b.endY), y - delta)
      const bHigh = Math.min(Math.max(b.startY, b.endY), y + delta)
      const aSlope =
        aHigh > aLow
          ? (graphTransitionTraceXAtY(a, aHigh) - graphTransitionTraceXAtY(a, aLow)) /
            (aHigh - aLow)
          : 0
      const bSlope =
        bHigh > bLow
          ? (graphTransitionTraceXAtY(b, bHigh) - graphTransitionTraceXAtY(b, bLow)) /
            (bHigh - bLow)
          : 0
      const parallel = Math.abs(Math.atan(aSlope) - Math.atan(bSlope)) < 0.01
      const centerlineGap = parallel
        ? Math.abs(difference) / Math.hypot(1, Math.max(Math.abs(aSlope), Math.abs(bSlope)))
        : Math.abs(difference)
      const nearRequiredCrossing = requiredCrossing && Math.abs(y - crossingY) <= nearCrossingWindow
      if (centerlineGap <= GRAPH_MIN_NORMAL_GAP && !nearRequiredCrossing) return false
    }
  }
  return true
}

function graphSelectStraighteningCandidates(
  routes: GraphTransitionSpec[],
  candidates: GraphStraighteningCandidate[],
  nodeLane: number,
  nodeY: number,
) {
  const selected = routes.slice()
  const radii = new Map<number, number>()
  const groups: GraphStraighteningCandidate[][] = []
  const bundled = new Map<string, GraphStraighteningCandidate[]>()
  for (const candidate of candidates) {
    if (!candidate.bundleKey) {
      groups.push([candidate])
      continue
    }
    const group = bundled.get(candidate.bundleKey)
    if (group) group.push(candidate)
    else {
      const next = [candidate]
      bundled.set(candidate.bundleKey, next)
      groups.push(next)
    }
  }

  for (const group of groups) {
    const maxRadius = Math.min(...group.map((candidate) => candidate.radius))
    for (const radius of graphStraighteningRadiusChoices(maxRadius)) {
      const proposed = selected.slice()
      for (const { routeIndex } of group) proposed[routeIndex] = { ...routes[routeIndex], radius }

      const clear = group.every(({ routeIndex, avoidNode, rejectSharedStart }) => {
        const route = proposed[routeIndex]
        if (avoidNode && Math.abs(graphTransitionXAtY(route, nodeY) - graphLaneX(nodeLane)) <= 5.76)
          return false
        if (
          rejectSharedStart &&
          proposed.some(
            (obstacle, index) =>
              index !== routeIndex &&
              route.startY === obstacle.startY &&
              graphLaneX(route.from) === graphLaneX(obstacle.from),
          )
        )
          return false
        return proposed.every(
          (obstacle, index) =>
            index === routeIndex || graphTransitionProfilesHaveClearance(route, obstacle, true),
        )
      })
      if (!clear) continue

      for (const { routeIndex } of group) {
        selected[routeIndex] = proposed[routeIndex]
        radii.set(routeIndex, radius)
      }
      break
    }
  }
  return radii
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
  // Row boundaries and half-row centers are already exact in CSS pixels.
  if (
    !Number.isSafeInteger(rowHeight) ||
    rowHeight < 0 ||
    !Number.isSafeInteger(rows.length * rowHeight * 1000)
  )
    throw new RangeError('Invalid graph height')
  const pathsByRow: GraphLinePath[][] = rows.map(() => [])
  // An interior cut is not a node. Both sides get the same dx/d|y|, even
  // when the second piece ends halfway down its row. Keep the middle of
  // longer runs at one pitch per row rather than accelerating at every cut.
  const step = ascending ? -1 : 1
  const sweeps = rows.map((row, i) => graphSweep(row, rows[i + step]))
  const mixed = rows.map((row, i) => rowHeight >= 2 && graphMixedCut(row, rows[i + step]))
  // Pair isolated events in history order, never across a missing page or
  // through another sweep. Longer runs retain their continuous slope.
  const profiles: (GraphTransfer | undefined)[] = []
  for (let i = ascending ? rows.length - 1 : 0; i >= 0 && i < rows.length; i += step) {
    if (rowHeight >= 2 && !profiles[i - step]?.origins && !sweeps[i - 1] && !sweeps[i + 1])
      profiles[i] = graphTransfer(rows[i], rows[i + step], !!sweeps[i], rowHeight)
  }
  const speed = (i: number, lane: number) => {
    const common = sweeps[i]?.get(lane)
    if (!rowHeight || !common) return 0
    if (mixed[i]) {
      // Both rows use short fillets. A control moves at most half a pitch;
      // ordered neighboring tracks stay ordered, even at different speeds.
      return GRAPH_LANE_WIDTH * Math.min(common / rowHeight, 0.5 / graphFilletRadius(rowHeight / 2))
    }
    // rho <= 0.38: even the faster handle fits in 0.95 lane. Adjacent
    // control points cannot switch order; two interior handles fit in 0.76.
    const pitches = sweeps[i - 1] || sweeps[i + 1] ? 1 : 2.5
    return (pitches * GRAPH_LANE_WIDTH) / rowHeight
  }
  for (const [rowIndex, row] of rows.entries()) {
    const radius =
      mixed[rowIndex] || mixed[rowIndex - step] ? graphMixedRadius(row, rowHeight) : undefined
    const departure = profiles[rowIndex]
    const entry = profiles[rowIndex - step]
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
        const baseline = connection.toSha
        let headIndex = -1
        let parentRouteIndex = -1
        for (let i = rowIndex + step; baseline && i >= 0 && i < rows.length; i += step) {
          const candidate = rows[i]
          if (candidate.commit.sha === baseline && !candidate.nodeOmitted) {
            headIndex = i
            break
          }
          if (
            parentRouteIndex < 0 &&
            candidate.edges.some(
              (edge) => edge.fromNode && edge.toSha === baseline && edge.to === connection.to,
            )
          )
            parentRouteIndex = i
        }
        // When the HEAD node is resident, keep the worktree route on its
        // reserved lane until that exact node. A side branch can also have a
        // parent edge to HEAD on a duplicate lane; only an edge reaching the
        // reserved worktree lane can end this route. Otherwise carry it to the
        // page boundary instead of introducing a false join or a short stub.
        const endY =
          headIndex >= 0
            ? (headIndex + Number(ascending)) * rowHeight
            : parentRouteIndex >= 0
              ? (parentRouteIndex + Number(!ascending)) * rowHeight
              : ascending
                ? 0
                : rows.length * rowHeight
        const endLane = connection.to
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
            ...(connection.toSha ? { toSha: connection.toSha } : {}),
          },
          undefined,
        )
      }
      continue
    }

    const parentEdges = row.edges.filter((item) => item.fromNode)
    const departureRatio = graphBendRatio(parentEdges, rowHeight / 2)
    const throughEdges = row.edges.filter((item) => !item.fromNode)
    const compactionRatio = graphBendRatio(throughEdges, rowHeight)
    const isolatedCompactionEligible = Boolean(
      !radius &&
      !departure &&
      !entry &&
      rows[rowIndex + step] &&
      rows[rowIndex - step] &&
      !sweeps[rowIndex] &&
      !sweeps[rowIndex - step] &&
      !graphHasCompactionContinuation(row, rows[rowIndex + step]) &&
      !graphHasCompactionContinuation(rows[rowIndex - step], row),
    )
    // An isolated one-pitch packet can translate the same cubic on every lane.
    // Keep its vertical tangents and constant horizontal spacing.
    const movingThrough = throughEdges.filter((edge) => edge.from !== edge.to)
    // A stationary track inside the fan crosses the fan regardless of the
    // outer packet. Only tracks sharing the moving corridor constrain its timing.
    const delayPacket =
      isolatedCompactionEligible &&
      !row.nodeOmitted &&
      row.incomingEdges.length === 1 &&
      movingThrough.length > 0 &&
      movingThrough.every(
        (edge) =>
          !edge.working &&
          edge.from - edge.to === 1 &&
          edge.from > row.incomingEdges[0].from &&
          edge.to > row.lane,
      ) &&
      parentEdges.every((edge) => edge.from === edge.to) &&
      graphCubicFits(1, rowHeight / 2, compactionRatio)
    const parallelCubic =
      delayPacket ||
      (isolatedCompactionEligible &&
        movingThrough.length >= 2 &&
        movingThrough.every((edge) => !edge.working && edge.from - edge.to === 1) &&
        graphIncomingCorridorsStayOrdered(row, throughEdges) &&
        parentEdges.every((edge) => edge.from === edge.to) &&
        throughEdges.every((edge) => edge.from > row.lane && edge.to > row.lane))
    const isolatedCompactionRadius =
      isolatedCompactionEligible && !parallelCubic
        ? graphIsolatedCompactionRadius(row, throughEdges, rowHeight)
        : undefined
    const arrivalSpeeds = row.incomingEdges.map((edge) => speed(rowIndex - step, edge.from))
    const arrivalRadius =
      !radius && !departure && !entry && rows[rowIndex - step]
        ? graphUnobstructedFanRadius(row, rowHeight / 2, arrivalSpeeds)
        : undefined
    const arrivalRatio = graphBendRatio(row.incomingEdges, rowHeight / 2)

    // Keep the all-or-nothing checks as fast paths, then try each otherwise
    // blocked route against its actual neighboring curves. Dense rows often
    // contain a clear outside channel beside an interleaved merge corridor.
    const transitionProfiles: GraphTransitionSpec[] = []
    const parentRouteIndices: number[] = []
    const throughRouteIndices: (number | undefined)[] = []
    const incomingRouteIndices: (number | undefined)[] = []
    for (const edge of parentEdges) {
      parentRouteIndices.push(transitionProfiles.length)
      transitionProfiles.push({
        from: edge.from,
        to: edge.to,
        startY: centerY,
        endY: exitY,
        ratio: departureRatio,
        startSpeed: 0,
        endSpeed: 0,
        radius,
      })
    }
    for (const edge of throughEdges) {
      if (!departure && !entry) {
        throughRouteIndices.push(transitionProfiles.length)
        transitionProfiles.push({
          from: edge.from,
          to: edge.to,
          startY: ascending ? bottomY : topY,
          endY: ascending ? topY : bottomY,
          ratio: compactionRatio,
          startSpeed: speed(rowIndex - step, edge.from),
          endSpeed: speed(rowIndex, edge.to),
          radius: radius ?? isolatedCompactionRadius,
        })
      } else throughRouteIndices.push(undefined)
    }
    if (row.incoming) {
      transitionProfiles.push({
        from: row.lane,
        to: row.lane,
        startY: entryY,
        endY: centerY,
        ratio: GRAPH_CURVE_CONTROL_RATIO,
        startSpeed: 0,
        endSpeed: 0,
      })
    }
    for (const [edgeIndex, edge] of row.incomingEdges.entries()) {
      if (!entry && !departure) {
        incomingRouteIndices.push(transitionProfiles.length)
        transitionProfiles.push({
          from: edge.from,
          to: edge.to,
          startY: entryY,
          endY: centerY,
          ratio: arrivalRatio,
          startSpeed: arrivalSpeeds[edgeIndex],
          endSpeed: 0,
          radius: radius ?? arrivalRadius,
        })
      } else incomingRouteIndices.push(undefined)
    }

    const straighteningCandidates: GraphStraighteningCandidate[] = []
    if (!row.nodeOmitted && !radius && !departure && !entry) {
      if (!arrivalRadius && rows[rowIndex - step]) {
        const fanRadius = graphFanRadius(row, rowHeight / 2, arrivalSpeeds)
        if (fanRadius) {
          for (const routeIndex of incomingRouteIndices) {
            if (routeIndex !== undefined)
              straighteningCandidates.push({
                routeIndex,
                radius: fanRadius,
                bundleKey: 'incoming-fan',
              })
          }
        }
      }

      if (isolatedCompactionEligible && !parallelCubic && !isolatedCompactionRadius) {
        const moving = throughEdges
          .map((edge, edgeIndex) => ({ edge, routeIndex: throughRouteIndices[edgeIndex] }))
          .filter(
            ({ edge, routeIndex }) =>
              routeIndex !== undefined &&
              edge.from !== edge.to &&
              !edge.working &&
              edge.from > row.lane &&
              edge.to > row.lane &&
              edge.to < edge.from &&
              !row.edges.some((item) => item.fromNode && item.to !== row.lane),
          )
        const span = Math.max(0, ...moving.map(({ edge }) => edge.from - edge.to))
        const compactionRadius = span ? graphBundleRadius(rowHeight, span) : undefined
        if (compactionRadius) {
          for (const { edge, routeIndex } of moving) {
            if (routeIndex !== undefined)
              straighteningCandidates.push({
                routeIndex,
                radius: compactionRadius,
                bundleKey: `through:${edge.from - edge.to}`,
                avoidNode: true,
                rejectSharedStart: true,
              })
          }
        }
      }
    }
    const straightenedRadii = graphSelectStraighteningCandidates(
      transitionProfiles,
      straighteningCandidates,
      row.lane,
      centerY,
    )

    for (const [parentIndex, edge] of parentEdges.entries()) {
      paths.push({
        id: `edge:${row.commit.sha}:${parentIndex}`,
        colorLane: edge.colorLane,
        dashed: edge.dashed,
        d: graphTransitionPath(edge.from, edge.to, centerY, exitY, departureRatio, 0, 0, radius),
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
    for (const [edgeIndex, edge] of throughEdges.entries()) {
      const target = departure?.targets.get(edge.from)
      const origin = entry?.origins?.get(edge.from)
      const startY = ascending ? bottomY : topY
      const endY = ascending ? topY : bottomY
      pushGraphPathAndOverlays(
        paths,
        {
          id: `through:${row.commit.sha}:${edge.from}:${edgeIndex}`,
          colorLane: edge.colorLane,
          dashed: edge.dashed,
          d:
            target !== undefined
              ? graphTransferPath(
                  edge.from,
                  target,
                  startY,
                  endY,
                  departure?.origins ? 'start' : 'short',
                  departure?.align,
                  departure?.radius,
                  departure?.curveRatio,
                )
              : origin !== undefined
                ? graphTransferPath(
                    origin,
                    edge.to,
                    startY,
                    endY,
                    'finish',
                    entry?.align,
                    entry?.radius,
                  )
                : graphTransitionPath(
                    edge.from,
                    edge.to,
                    startY,
                    endY,
                    compactionRatio,
                    speed(rowIndex - step, edge.from),
                    speed(rowIndex, edge.to),
                    radius ??
                      isolatedCompactionRadius ??
                      straightenedRadii.get(throughRouteIndices[edgeIndex] ?? -1),
                  ),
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

    for (const [edgeIndex, edge] of row.incomingEdges.entries()) {
      const origin = entry?.origins?.get(edge.from)
      pushGraphPathAndOverlays(
        paths,
        {
          id: `incoming:${row.commit.sha}:${edge.from}`,
          colorLane: edge.colorLane,
          dashed: edge.dashed,
          d:
            origin !== undefined
              ? graphTransferPath(
                  origin,
                  edge.to,
                  entryY,
                  centerY,
                  'node',
                  entry?.align,
                  entry?.radius,
                )
              : departure
                ? graphTransferPath(
                    edge.from,
                    edge.to,
                    entryY,
                    centerY,
                    'fan',
                    false,
                    departure.radius,
                    departure.curveRatio,
                  )
                : graphTransitionPath(
                    edge.from,
                    edge.to,
                    entryY,
                    centerY,
                    arrivalRatio,
                    arrivalSpeeds[edgeIndex],
                    0,
                    radius ??
                      arrivalRadius ??
                      straightenedRadii.get(incomingRouteIndices[edgeIndex] ?? -1),
                  ),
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
  if (includeWorkingConnector) {
    for (const index of [0, pathsByRow.length - 1]) {
      if (index >= firstRow && index < afterLastRow) continue
      for (const path of pathsByRow[index] ?? []) {
        if (path.fromSha === '*' && path.maxY >= visibleTop && path.minY <= visibleBottom)
          paths.push(path)
      }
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
  projection: 'rows' | 'lanes' = 'rows',
  reserveBaseline?: boolean,
  connectWorkingRoute = true,
): GraphLayoutState {
  const workingCommit = commits.find((commit) => commit.sha === '*')
  const history = commits.filter((commit) => commit.sha !== '*')
  const ordered = ascending ? [...history].reverse() : history
  const baseline = baselineSha || workingCommit?.parents[0] || ''
  const reserveBaselineLane = reserveBaseline ?? filtered
  // A real history always starts with its first ordered commit. Only a partial
  // result may reserve an exact baseline so that filtered routes remain stable.
  const hasBaseline = Boolean(
    reserveBaselineLane &&
    baseline &&
    history.length > 0 &&
    (!filtered || history.some((commit) => commit.sha === baseline)),
  )
  let truncated = initialTruncated || initialLanes.length > GRAPH_MAX_LANES
  let lanes = [...initialLanes].slice(0, GRAPH_MAX_LANES)
  // An exact filtered baseline can retain its established position. Otherwise
  // the first returned history commit starts at lane zero, unless the dirty
  // worktree row reserves its checked-out HEAD ancestry there.
  if (!continuation && lanes.length === 0 && hasBaseline) {
    lanes = [
      {
        sha: baseline,
        colorLane: 0,
        ...(workingCommit?.parents[0] === baseline ? {} : { reserved: true as const }),
      },
    ]
  }
  const workingHeadSha = workingCommit?.parents[0]
  const workingRouteConfirmed = Boolean(connectWorkingRoute && workingHeadSha)
  const seededWorkingRouteLane = graphWorkingLane(lanes)
  const seededWorkingRoute = seededWorkingRouteLane >= 0 ? lanes[seededWorkingRouteLane] : undefined
  const hasCurrentWorkingRoute = Boolean(
    workingHeadSha &&
    seededWorkingRoute &&
    (seededWorkingRoute.workingRouteHead === workingHeadSha ||
      (!seededWorkingRoute.workingRouteHead && seededWorkingRoute.sha === workingHeadSha)),
  )
  if (seededWorkingRoute && !hasCurrentWorkingRoute) {
    const { reserved: _reserved, workingRoute: _workingRoute, ...ordinaryPath } = seededWorkingRoute
    lanes[seededWorkingRouteLane] = ordinaryPath
  }
  if (workingCommit && workingRouteConfirmed && !hasCurrentWorkingRoute) {
    const headLane = workingHeadSha ? lanes.findIndex((path) => path?.sha === workingHeadSha) : -1
    const trackedHead = lanes[headLane] ?? {
      sha: workingHeadSha!,
      colorLane: nextGraphColorLane(lanes),
    }
    const headPath = {
      ...trackedHead,
      reserved: true as const,
      workingRoute: true as const,
      workingRouteHead: workingHeadSha,
    }
    lanes = [headPath, ...lanes.filter((_, index) => index !== headLane)]
    if (lanes.length > GRAPH_MAX_LANES) {
      truncated = true
      lanes = lanes.slice(0, GRAPH_MAX_LANES)
    }
  }
  const output: GraphLayoutRow[] = []
  const workingParentSha = workingRouteConfirmed ? workingHeadSha : undefined
  for (const commit of ordered) {
    const before = [...lanes]
    const incomingLanes = before.flatMap((path, index) => (path?.sha === commit.sha ? [index] : []))
    const lane = incomingLanes[0] ?? firstOpenGraphLane(before)
    const workingRouteLane = graphWorkingLane(before)
    const followsWorkingRoute = incomingLanes.includes(workingRouteLane) && workingRouteLane >= 0
    const workingRouteHead =
      workingRouteLane >= 0
        ? before[workingRouteLane]?.workingRouteHead || workingHeadSha
        : undefined
    const workingTrackLane = workingParentSha
      ? before.findIndex((path) => path?.sha === workingParentSha)
      : -1
    if (lane >= GRAPH_MAX_LANES) {
      // Preserve existing paths through this row. Reusing an occupied lane for
      // an unrelated commit would invent ancestry, so omit its node and edges.
      truncated = true
      if (projection === 'lanes') continue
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
    const incomingWorking =
      startsAtWorkingTree && (lane === workingTrackLane || workingTrackLane < 0)
    const incoming =
      (incomingLanes.includes(lane) && !before[lane]?.reserved && hasEarlierTrack) ||
      startsAtWorkingTree ||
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
    // At a many-to-one arrival, recycle the released corridor for paths already
    // passing through the node. New side parents can depart outside those paths.
    const firstReleased = incomingLanes[1]
    const preferOuterParent =
      incomingLanes.length >= 3 &&
      before.some((path, index) => path && index > firstReleased && !consumedLanes.has(index))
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
      const openLane = firstOpenGraphLane(next)
      const outerLane = next.length
      const target =
        parentIndex === 0
          ? lane
          : matchingParentLane >= 0
            ? matchingParentLane
            : preferOuterParent && outerLane < GRAPH_MAX_LANES
              ? outerLane
              : openLane
      if (target >= GRAPH_MAX_LANES) {
        truncated = true
        rawParentLanes.push(-1)
        continue
      }
      const parentColorLane =
        next[target]?.colorLane ?? (parentIndex === 0 ? colorLane : nextGraphColorLane(next))
      if (!next[target]) {
        next[target] = {
          sha: parent,
          colorLane: parentColorLane,
          ...(parentIndex === 0 && followsWorkingRoute && workingRouteHead
            ? { workingRoute: true as const, workingRouteHead }
            : {}),
        }
      } else {
        const path = activateGraphLane(next[target])
        next[target] =
          parentIndex === 0 && followsWorkingRoute && workingRouteHead
            ? { ...path, workingRoute: true, workingRouteHead }
            : path
      }
      if (
        ((parentIndex > 0 && matchingParentLane >= 0) || parent === workingParentSha) &&
        next[target]
      ) {
        // Preserve the exact matched parent lane's original branch color.
        // A path joining the muted worktree underlay also keeps its real color
        // over the remaining shared lane. The merge node may have another color.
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
    lanes = nextLanes.slice(0, GRAPH_MAX_LANES)
    // Seeds and evicted page prefixes need the same lane transitions, not the
    // drawable rows and pass-through edges for every commit in the prefix.
    if (projection === 'lanes') continue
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
  }
  const rows = ascending ? output.reverse() : output
  if (!workingCommit || projection === 'lanes') return { rows, lanes, truncated }

  const displayWorkingParentSha = workingCommit.parents[0] ?? ''
  const headRow = rows.find((row) => row.commit.sha === displayWorkingParentSha)
  const trackedHeadLane = displayWorkingParentSha
    ? lanes.findIndex((path) => path?.sha === displayWorkingParentSha)
    : -1
  const workingRouteLane = graphWorkingLane(lanes)
  const initialHeadLane = displayWorkingParentSha
    ? initialLanes.findIndex((path) => path?.sha === displayWorkingParentSha)
    : -1
  const visibleHeadLane = headRow && !headRow.nodeOmitted ? headRow.lane : -1
  // Keep the synthetic future commit on the exact reserved HEAD track. A
  // visible child can also have a duplicate lane pointing at HEAD; that lane
  // must not pull the worktree connector across unrelated paths.
  const routeLane =
    visibleHeadLane >= 0
      ? visibleHeadLane
      : trackedHeadLane >= 0
        ? trackedHeadLane
        : workingRouteLane
  const hasWorkingRoute =
    workingRouteConfirmed &&
    Boolean(displayWorkingParentSha) &&
    // The exact baseline may be outside the resident page. Keep its reserved
    // lane connected to the page edge, then join only when the real SHA arrives.
    (visibleHeadLane >= 0 || (!headRow && (trackedHeadLane >= 0 || workingRouteLane >= 0)))
  // The future worktree node is always the leftmost lane. Its connector has a
  // separate target lane so a page-edge parent route can still reach its exact
  // SHA without moving the `*` node off lane zero.
  const lane = 0
  const colorLane =
    (visibleHeadLane >= 0 ? headRow?.colorLane : undefined) ??
    (trackedHeadLane >= 0 ? lanes[trackedHeadLane]?.colorLane : undefined) ??
    (initialHeadLane >= 0 ? initialLanes[initialHeadLane]?.colorLane : undefined) ??
    (workingRouteLane >= 0 ? lanes[workingRouteLane]?.colorLane : undefined) ??
    0
  const marker: GraphLayoutRow = {
    commit: workingCommit,
    lane,
    colorLane,
    incoming: false,
    incomingEdges: [],
    // A seeded first-parent lane can already be older than the worktree parent.
    edges:
      hasWorkingRoute && !(hasCurrentWorkingRoute && seededWorkingRoute?.sha !== workingHeadSha)
        ? [
            {
              from: lane,
              to: routeLane,
              colorLane,
              dashed: false,
              toSha: displayWorkingParentSha,
              working: true,
              fromNode: true,
            },
          ]
        : [],
    width: Math.max(
      lane + 1,
      hasWorkingRoute ? routeLane + 1 : 0,
      headRow?.width ?? Math.max(1, ...rows.map((row) => row.width)),
    ),
  }
  return {
    rows: ascending ? [...rows, marker] : [marker, ...rows],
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
  reserveBaseline?: boolean,
  connectWorkingRoute = true,
): GraphLayoutRow[] {
  return layoutGitGraphWithState(
    commits,
    ascending,
    filtered,
    continuation,
    initialLanes,
    baselineSha,
    initialTruncated,
    'rows',
    reserveBaseline,
    connectWorkingRoute,
  ).rows
}

type WorkingTreeRouteInput = {
  enabled: boolean
  searching: boolean
  ascending: boolean
  firstPageOffset: number | undefined
  head: string | undefined
  baseline: string | undefined
  availableCommits: GitGraphCommit[]
  seededWorkingLane?: boolean
  completeLayoutSeed?: boolean
}

function hasConfirmedWorkingTreePath(input: WorkingTreeRouteInput) {
  const hasVisibleHeadPath = Boolean(
    input.head &&
    input.availableCommits.some(
      (commit) => commit.sha === input.head || commit.parents.includes(input.head!),
    ),
  )
  const hasExactBaseline = Boolean(
    input.head &&
    input.baseline === input.head &&
    (input.firstPageOffset === 0 || input.seededWorkingLane || input.completeLayoutSeed),
  )
  return Boolean(input.head && (hasVisibleHeadPath || input.seededWorkingLane || hasExactBaseline))
}

export function shouldConnectWorkingTreeRoute(input: WorkingTreeRouteInput) {
  return Boolean(input.enabled && !input.searching && hasConfirmedWorkingTreePath(input))
}

export function shouldReserveWorkingTreeLane(input: WorkingTreeRouteInput) {
  return Boolean(input.enabled && !input.searching)
}
