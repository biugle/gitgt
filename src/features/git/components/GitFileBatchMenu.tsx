import { useT } from '../i18n'
import { canBatchFile, gitFileBatches } from '../lib/gitFileBatches'
import type { GitFile } from '../lib/ipc'
import { useGit } from '../store/git'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'
import { usePickerMenu } from './Picker'

export function GitFileBatchMenu({
  root,
  files,
  staged,
  disabled,
}: {
  root: string
  files: GitFile[]
  staged: boolean
  disabled: boolean
}) {
  const t = useT()
  const label = t(staged ? '更多已暂存操作' : '更多未暂存操作')
  const { menu, toggle, close } = usePickerMenu(false, 190)
  function items(): MenuItem[] {
    const { batches, all } = gitFileBatches(files)
    const result: MenuItem[] = batches.map((batch) => ({
      label: t(staged ? batch.unstage : batch.stage),
      shortcut: String(batch.files.length),
      onClick: () => {
        const git = useGit.getState()
        const update = staged ? git.unstage : git.stage
        void update(
          root,
          batch.files.map((file) => file.path),
          batch.files,
        )
      },
    }))
    if (!staged) {
      const discard = (files: GitFile[], key: string, danger = false): MenuItem => ({
        label: t(key),
        shortcut: String(files.length),
        danger,
        onClick: () => void useGit.getState().discardAllChanges(root, files, t(key)),
      })
      result.push(
        { type: 'separator' },
        ...batches.map((batch) => discard(batch.files, batch.discard)),
        { type: 'separator' },
        discard(all, 'git.discardAllChanges', true),
      )
    }
    return result
  }
  return (
    <>
      <button
        type="button"
        aria-label={label}
        data-tip={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        disabled={disabled || !files.some(canBatchFile)}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg aria-expanded:bg-hover disabled:cursor-not-allowed disabled:opacity-40"
        onClick={toggle}
      >
        <Icon name="more" size={14} />
      </button>
      {menu && (
        <ContextMenu
          anchor={menu.anchor}
          x={menu.x}
          y={menu.y}
          align="end"
          minWidth={menu.width}
          focusFirstOnOpen={menu.focusFirstOnOpen}
          items={items()}
          onClose={close}
        />
      )}
    </>
  )
}
