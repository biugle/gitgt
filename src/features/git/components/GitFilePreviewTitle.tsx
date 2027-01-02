import { FileIcon, FileStatusMark } from './FileIcon'
import type { ReactNode } from 'react'
import { useSettings } from '../store/settings'
import { useT } from '../i18n'
import type { GitFile, PreviewFormat } from '../lib/ipc'

/** Highlight a real suffix, or the basename for dotfiles and extensionless files. */
function fileTitleParts(path: string) {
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
  if (!file)
    return (
      <span className="min-w-0 flex-1 truncate text-muted" title={fallback}>
        {fallback}
      </span>
    )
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

export function usePreviewFormatEnabled() {
  return useSettings((s) => s.builtinTextEditor && s.showFileEncoding)
}

export function GitPreviewHeading({
  file,
  fallback,
  previousPath,
  format,
  syntax,
}: {
  file?: GitFile
  fallback?: string
  previousPath?: string | null
  format?: PreviewFormat
  syntax?: ReactNode
}) {
  const t = useT()
  return (
    <div data-preview-heading className="flex min-w-0 flex-1 items-center gap-2">
      <div className="flex min-w-0">
        <GitFilePreviewTitle file={file} previousPath={previousPath} fallback={fallback} />
      </div>
      {(format || syntax) && (
        <div data-preview-encoding className="flex shrink-0 items-center gap-1 text-xs text-muted">
          {format && (
            <span className="text-3xs">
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

export function FilePathTitle({ path, reveal }: { path: string; reveal?: () => void }) {
  const t = useT()
  const { prefix, accent, hasExtension } = fileTitleParts(path)
  // Let CSS shorten the middle on resize. Keep both text runs in logical order
  // for selection/copy and never split a UTF-16 surrogate pair between them.
  const stem = hasExtension ? prefix : path
  const chars = Array.from(stem)
  const cut = chars
    .slice(0, Math.max(Math.ceil(chars.length / 2), chars.length - 12))
    .join('').length
  function part(start: number, end: number) {
    return (
      <>
        {prefix.slice(start, end)}
        {end > prefix.length && (
          <span className="text-accent">{path.slice(Math.max(start, prefix.length), end)}</span>
        )}
      </>
    )
  }
  return (
    <span
      role={reveal ? 'button' : undefined}
      tabIndex={reveal ? 0 : undefined}
      className={`flex min-w-0 items-center gap-1 ${reveal ? 'cursor-pointer' : 'cursor-text'}`}
      data-tip={path + (reveal ? '\n' + t('git.revealFile') : '')}
      aria-label={reveal ? t('git.revealFile') + ' · ' + path : undefined}
      onDoubleClick={reveal}
      onKeyDown={(event) => {
        if (reveal && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          if (!event.repeat) reveal()
        }
      }}
    >
      <FileIcon name={path} size={16} standalone />
      <span className="git-file-name flex min-w-0 select-text whitespace-nowrap" title={path}>
        <span className="min-w-0 truncate" data-tip={path}>
          {part(0, cut)}
        </span>
        <span dir="rtl" className="min-w-0 overflow-hidden" style={{ flexShrink: 0.1 }}>
          <bdi dir="ltr">{part(cut, stem.length)}</bdi>
        </span>
        {hasExtension && <span className="shrink-0 text-accent">{accent}</span>}
      </span>
    </span>
  )
}

export function HistoryTitle({ path, line }: { path: string; line?: number }) {
  const t = useT()
  return (
    <>
      <span className="shrink-0">{line == null ? t('文件历史') : t('行历史')} ·</span>
      <FilePathTitle path={path} />
      {line != null && <span className="shrink-0 text-muted">:{line}</span>}
    </>
  )
}
