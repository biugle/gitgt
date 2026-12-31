import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { isCompositionKey } from '../../../shared/keyboard'
import { useT } from '../i18n'
import { gitFileRowPadding, type GitFileRow } from '../lib/gitGraphFiles'
import { FileStatusMark } from './FileIcon'
import { Icon } from './Icon'

export function GitFileGroup({
  label,
  group,
  expanded,
  height,
  index,
  toggle,
}: {
  label: string
  group: NonNullable<GitFileRow['group']>
  expanded: boolean
  height: number
  index: number
  toggle: (closed?: boolean) => void
}) {
  const t = useT()
  const name = t(label)
  return (
    <button
      type="button"
      role="treeitem"
      aria-level={1}
      aria-expanded={expanded}
      data-file-row={index}
      title={name}
      className="git-file-row flex w-full items-center gap-1 bg-panel pr-3 text-left text-xs hover:bg-hover"
      style={{ height, paddingLeft: gitFileRowPadding(0) }}
      onClick={() => toggle()}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        toggle(event.key === 'ArrowLeft')
      }}
    >
      <span className="git-file-marker w-[14px]">
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={10} />
      </span>
      <FileStatusMark status={group.code} />
      <span className="git-file-name min-w-0 truncate font-semibold">{name}</span>
      <span className="shrink-0 tabular-nums text-muted">{group.count}</span>
    </button>
  )
}

/** Keep navigation on the file rows, without moving focus off checkboxes or their menus. */
export function useGroupNavigation(count: number, height: number, onScroll: (top: number) => void) {
  const pending = useRef<{ node: HTMLDivElement; index: number } | null>(null)
  const focus = (node: HTMLDivElement, index: number) => {
    const row = node.querySelector<HTMLElement>(`[data-file-row="${index}"]`)
    row?.focus({ preventScroll: true })
    return !!row
  }
  useLayoutEffect(() => {
    if (pending.current) {
      focus(pending.current.node, pending.current.index)
      pending.current = null
    }
  })
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (isCompositionKey(event.nativeEvent) || !(event.target instanceof HTMLElement)) return
    const index = event.target.dataset.fileRow
    if (index === undefined) return
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? count - 1
          : event.key === 'ArrowDown'
            ? Number(index) + 1
            : event.key === 'ArrowUp'
              ? Number(index) - 1
              : -1
    if (next < 0 || next >= count) return
    event.preventDefault()
    const node = event.currentTarget
    const top = next * height
    if (top < node.scrollTop) node.scrollTop = top
    else if (top + height > node.scrollTop + node.clientHeight)
      node.scrollTop = top + height - node.clientHeight
    onScroll(node.scrollTop)
    if (!focus(node, next)) pending.current = { node, index: next }
  }
}
