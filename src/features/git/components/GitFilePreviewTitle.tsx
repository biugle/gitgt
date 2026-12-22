import { FileIcon, fileStatusClass, isConflictFileStatus } from './FileIcon'
import { Icon } from './Icon'
import type { GitFile } from '../lib/ipc'

export function GitFilePreviewTitle({
  file,
  fallback = '',
  previousPath,
}: {
  file?: GitFile | null
  fallback?: string
  previousPath?: string | null
}) {
  if (!file) return <span className="min-w-0 flex-1 truncate text-muted">{fallback}</span>
  const { path, status } = file
  const filenameStart = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1
  const dot = path.lastIndexOf('.')
  const accentStart = dot > filenameStart && dot < path.length - 1 ? dot : filenameStart
  const title = previousPath ? `${previousPath} → ${path}` : path
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 text-xs" data-file-preview-title>
      <span
        className={`git-file-marker git-file-status ${fileStatusClass(status)}`}
        aria-label={status}
      >
        {isConflictFileStatus(status) ? (
          <Icon name="warning" size={14} />
        ) : status === '?' ? (
          'A'
        ) : (
          status
        )}
      </span>
      <span className="git-file-marker w-[14px]">
        <FileIcon name={path} size={14} />
      </span>
      <span
        className="git-file-name min-w-0 select-text cursor-text truncate font-semibold text-fg"
        title={title}
      >
        {previousPath ? `${previousPath} → ` : ''}
        {path.slice(0, accentStart)}
        <span className="text-accent">{path.slice(accentStart)}</span>
      </span>
    </div>
  )
}
