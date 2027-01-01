import { FileIcon } from '../git/components/FileIcon'
import { fileTitleParts } from '../git/components/GitFilePreviewTitle'
import { Icon } from '../git/components/Icon'
import { useT } from '../git/i18n'

export const iconButton =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted enabled:hover:bg-hover enabled:hover:text-fg disabled:cursor-not-allowed disabled:opacity-40'

export function EditorTitle({ path, dirty }: { path: string; dirty: boolean }) {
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
    <>
      <FileIcon name={path} size={16} standalone />
      <span
        className="git-file-name flex min-w-0 cursor-text select-text whitespace-nowrap"
        title={path}
      >
        <span className="min-w-0 truncate" data-tip={path}>
          {part(0, cut)}
        </span>
        <span dir="rtl" className="min-w-0 overflow-hidden" style={{ flexShrink: 0.1 }}>
          <bdi dir="ltr">{part(cut, stem.length)}</bdi>
        </span>
        {hasExtension && <span className="shrink-0 text-accent">{accent}</span>}
      </span>
      {dirty && (
        <span
          role="img"
          aria-label={t('未保存的更改')}
          data-tip={t('未保存的更改')}
          className="h-2 w-2 shrink-0 rounded-full bg-accent"
        />
      )}
    </>
  )
}

type Action = { label: string; shortcut: string; disabled: boolean; onClick: () => void }
export function EditorToolbar({
  save,
  undo,
  redo,
  find,
  searching,
}: {
  save: Action
  undo: Action
  redo: Action
  find: Action
  searching: boolean
}) {
  const t = useT()
  const props = (action: Action) => ({
    'aria-label': action.label,
    'data-tip': action.label + ' (' + action.shortcut + ')',
    disabled: action.disabled,
    onClick: action.onClick,
  })
  return (
    <div
      role="group"
      aria-label={t('common.edit')}
      className="flex shrink-0 items-center gap-1"
      onMouseDown={(event) => event.preventDefault()}
    >
      <button className={iconButton} {...props(undo)}>
        <Icon name="undo" size={15} />
      </button>
      <button className={iconButton} {...props(redo)}>
        <Icon name="undo" size={15} style={{ transform: 'scaleX(-1)' }} />
      </button>
      <button
        className={iconButton + ' aria-expanded:bg-row-selected aria-expanded:text-accent'}
        {...props(find)}
        aria-expanded={searching}
      >
        <Icon name="search" size={15} />
      </button>
      <button className={iconButton} {...props(save)}>
        <Icon name="save" size={15} />
      </button>
    </div>
  )
}
