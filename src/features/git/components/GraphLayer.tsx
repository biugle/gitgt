import { memo, useMemo } from 'react'
import { gitLaneColor } from '../lib/gitGraphColors'
import {
  graphRowPathsByRow,
  graphVisiblePaths,
  graphLaneX,
  graphNodeCenterY,
  type GraphLayoutRow,
} from '../lib/gitGraphLayout'

export const GraphLayer = memo(function GraphLayer({
  rows,
  width,
  ascending,
  head,
  visibleStart,
  visibleEnd,
  showWorkingNode,
  rowHeight = 28,
}: {
  rows: GraphLayoutRow[]
  width: number
  ascending: boolean
  head: string
  visibleStart: number
  visibleEnd: number
  showWorkingNode: boolean
  rowHeight?: number
}) {
  const pathsByRow = useMemo(
    () => graphRowPathsByRow(rows, ascending, rowHeight),
    [rows, ascending, rowHeight],
  )
  const paths = useMemo(
    () => graphVisiblePaths(pathsByRow, visibleStart, visibleEnd, rowHeight, true),
    [pathsByRow, visibleStart, visibleEnd, rowHeight, showWorkingNode],
  )
  const visibleNodes = useMemo(() => {
    const nodes = rows
      .slice(visibleStart, visibleEnd)
      .map((row, index) => ({ row, index: visibleStart + index }))
    if (!ascending && showWorkingNode && visibleStart === 1 && rows[0])
      nodes.unshift({ row: rows[0], index: 0 })
    return nodes.filter(({ row }) => !row.nodeOmitted)
  }, [rows, visibleStart, visibleEnd, showWorkingNode, ascending])
  if (!rows.length) return null
  const hiddenFirst = !showWorkingNode && rows[0]?.commit.sha === '*'
  const height =
    (rows.length - Number(hiddenFirst || (!showWorkingNode && rows.at(-1)?.commit.sha === '*'))) *
    rowHeight
  return (
    <div
      data-git-graph-clip
      data-git-graph-layer
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-0 min-w-0"
      style={{ width, height, overflow: 'hidden' }}
    >
      <svg
        data-git-graph
        viewBox={hiddenFirst ? `0 ${rowHeight} ${width} ${height}` : undefined}
        width={width}
        height={height}
        aria-hidden="true"
        className="block overflow-hidden"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths.map((path) => (
          <path
            key={path.id}
            data-git-graph-path={path.id}
            d={path.d}
            fill="none"
            stroke={path.working ? 'var(--c-muted)' : gitLaneColor(path.colorLane)}
            strokeWidth="1.5"
            strokeDasharray={path.dashed ? '3 2' : undefined}
          />
        ))}
        {visibleNodes.map(({ row, index }) => {
          const working = row.commit.sha === '*'
          const color = working ? 'var(--c-muted)' : gitLaneColor(row.colorLane)
          const isHead = !working && row.commit.sha === head
          return (
            <g key={`node-${row.commit.sha}`} data-git-graph-row={row.commit.sha}>
              <circle
                data-git-lane={row.lane}
                data-git-color-lane={row.colorLane}
                data-git-sha={row.commit.sha}
                cx={graphLaneX(row.lane)}
                cy={index * rowHeight + graphNodeCenterY(rowHeight)}
                r={working || isHead ? 4 : 3}
                fill={working || isHead ? 'var(--c-bg)' : color}
                stroke={color}
                strokeWidth="2"
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
})
