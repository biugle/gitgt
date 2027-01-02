import { FilePathTitle } from '../git/components/GitFilePreviewTitle'
import { Icon } from '../git/components/Icon'
import { useT } from '../git/i18n'

export const iconButton =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted enabled:hover:bg-hover enabled:hover:text-fg disabled:cursor-not-allowed disabled:opacity-40'

export function EditorTitle({
  path,
  dirty,
  reveal,
}: {
  path: string
  dirty: boolean
  reveal?: () => void
}) {
  const t = useT()
  return (
    <>
      <FilePathTitle path={path} reveal={reveal} />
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
function actionProps(action: Action) {
  return {
    'aria-label': action.label,
    'data-tip': action.label + ' (' + action.shortcut + ')',
    disabled: action.disabled,
    onClick: action.onClick,
  }
}

export function EditorFindButton({ find, searching }: { find: Action; searching: boolean }) {
  return (
    <button
      className={iconButton + ' aria-expanded:bg-row-selected aria-expanded:text-accent'}
      {...actionProps(find)}
      onMouseDown={(event) => event.preventDefault()}
      aria-expanded={searching}
    >
      <Icon name="search" size={15} />
    </button>
  )
}
export function EditorToolbar({ save, undo, redo }: { save?: Action; undo: Action; redo: Action }) {
  const t = useT()
  return (
    <div
      role="group"
      aria-label={t('common.edit')}
      className="flex shrink-0 items-center gap-1"
      onMouseDown={(event) => event.preventDefault()}
    >
      <button className={iconButton} {...actionProps(undo)}>
        <Icon name="undo" size={15} />
      </button>
      <button className={iconButton} {...actionProps(redo)}>
        <Icon name="undo" size={15} style={{ transform: 'scaleX(-1)' }} />
      </button>
      {save && (
        <button className={iconButton} {...actionProps(save)}>
          <Icon name="save" size={15} />
        </button>
      )}
    </div>
  )
}
