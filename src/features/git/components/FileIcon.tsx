import { useLayoutEffect, useSyncExternalStore } from 'react'
import icons from '../lib/file-icons.json'
import { Icon } from './Icon'
import { isConflictFileStatus } from '../lib/gitFileKinds'
export const fileStatusClass = (status?: string) =>
  isConflictFileStatus(status)
    ? 'text-conflict'
    : status === 'A' || status === '?'
      ? 'text-info'
      : status === 'D'
        ? 'text-danger'
        : status?.startsWith('R')
          ? 'text-success'
          : status?.startsWith('C')
            ? 'text-accent'
            : status
              ? 'text-warning'
              : ''
export function FileStatusMark({
  status,
  conflictLabel,
}: {
  status: string
  conflictLabel?: string
}) {
  return (
    <span
      className={`git-file-marker git-file-status ${conflictLabel ? 'text-conflict' : fileStatusClass(status)}`}
      aria-label={conflictLabel ?? status}
    >
      {conflictLabel || isConflictFileStatus(status) ? (
        <Icon name="warning" size={conflictLabel ? 15 : 14} />
      ) : status === '?' ? (
        'A'
      ) : (
        status
      )}
    </span>
  )
}

export function resolveFileIcon(name: string, isDir = false, isOpen = false) {
  const lower = name.split(/[\\/]/).at(-1)?.toLowerCase() ?? ''
  if (isDir) return isOpen ? icons.defaultFolderOpen : icons.defaultFolder
  return (icons.ext as Record<string, string>)[lower.split('.').at(-1) ?? ''] ?? icons.defaultFile
}
// Reference counts contain only icon types in mounted (virtualized) rows.
const mounted = new Map<string, number>()
const listeners = new Set<() => void>()
let visible: string[] = []
function retain(type: string) {
  mounted.set(type, (mounted.get(type) ?? 0) + 1)
  publish()
  return () => {
    const count = (mounted.get(type) ?? 1) - 1
    if (count) mounted.set(type, count)
    else mounted.delete(type)
    publish()
  }
}
function publish() {
  const next = [...mounted.keys()].sort()
  if (next.join('|') === visible.join('|')) return
  visible = next
  listeners.forEach((listener) => listener())
}
export function FileIconSprite() {
  const types = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => visible,
  )
  return (
    <svg
      aria-hidden="true"
      data-file-icon-sprite
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
    >
      {types.map((type) => (
        <symbol
          key={type}
          id={`gitgt-file-${type}`}
          viewBox={(icons.viewBoxes as Record<string, string>)[type] ?? '0 0 16 16'}
          dangerouslySetInnerHTML={{ __html: (icons.sprite as Record<string, string>)[type] }}
        />
      ))}
    </svg>
  )
}
export function FileIcon({
  name,
  isDir = false,
  isOpen = false,
  size = 16,
  className,
  standalone = false,
}: {
  name: string
  isDir?: boolean
  isOpen?: boolean
  size?: number
  className?: string
  standalone?: boolean
  status?: string
}) {
  const type = resolveFileIcon(name, isDir, isOpen)
  useLayoutEffect(() => (standalone ? undefined : retain(type)), [type, standalone])
  return (
    <svg
      width={size}
      height={size}
      viewBox={standalone ? (icons.viewBoxes as Record<string, string>)[type] : '0 0 16 16'}
      aria-hidden="true"
      className={className}
      style={{
        flex: '0 0 auto',
        display: 'block',
        color:
          type === icons.defaultFile
            ? 'color-mix(in srgb, var(--c-fg) 60%, var(--c-bg))'
            : undefined,
      }}
    >
      {/* A standalone configuration dialog can run without a workspace sprite. */}
      {standalone ? (
        <g dangerouslySetInnerHTML={{ __html: (icons.sprite as Record<string, string>)[type] }} />
      ) : (
        <use href={`#gitgt-file-${type}`} />
      )}
    </svg>
  )
}
