import { FileIcon, FileStatusMark } from './FileIcon'
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import type { GitFile, PreviewFormat } from '../lib/ipc'

/** Highlight a real suffix, or the basename for dotfiles and extensionless files. */
export function fileTitleParts(path: string) {
  const filenameStart = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1
  const dot = path.lastIndexOf('.')
  const start = dot > filenameStart && dot < path.length - 1 ? dot : filenameStart
  return {
    prefix: path.slice(0, start),
    accent: path.slice(start),
    hasExtension: start !== filenameStart,
  }
}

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
  const { prefix, accent } = fileTitleParts(path)
  const title = previousPath ? `${previousPath} → ${path}` : path
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 text-xs" data-file-preview-title>
      <FileStatusMark status={status} />
      <span className="git-file-marker w-[14px]">
        <FileIcon name={path} size={14} />
      </span>
      <span
        className="git-file-name min-w-0 select-text cursor-text truncate font-semibold text-fg"
        title={title}
      >
        {previousPath ? `${previousPath} → ` : ''}
        {prefix}
        <span className="text-accent">{accent}</span>
      </span>
    </div>
  )
}

export function GitPreviewHeading({
  file,
  fallback,
  format,
  syntax,
}: {
  file?: GitFile
  fallback?: string
  format?: PreviewFormat
  syntax?: ReactNode
}) {
  const t = useT()
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <div className="flex min-w-0">
        <GitFilePreviewTitle file={file} fallback={fallback} />
      </div>
      {(format || syntax) && (
        <div data-preview-encoding className="flex shrink-0 items-center gap-1 text-xs text-muted">
          {format && (
            <span>
              {format.encoding || t('编码未知')}
              {format.eol && ' · ' + (format.eol === 'mixed' ? t('混合换行') : format.eol)}
            </span>
          )}
          {syntax}
        </div>
      )}
    </div>
  )
}
