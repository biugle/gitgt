import { useState } from 'react'
import { useT } from '../i18n'
import { canBatchFile, discardDeletesFile, gitFileBatches } from '../lib/gitFileBatches'
import type { FileGroup } from '../lib/gitFileKinds'
import type { GitFile } from '../lib/ipc'
import { useGit } from '../store/git'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { FileStatusMark } from './FileIcon'
import { Icon } from './Icon'
import { usePickerMenu } from './Picker'
import { VirtualList } from './VirtualList'

function PreviewPath({ path }: { path: string }) {
  const slash = path.lastIndexOf('/')
  const name = path.slice(slash + 1)
  // Give the basename priority. If even that is too wide, clip from the middle
  // while preserving the extension and the original left-to-right text order.
  const prefix = name.match(/^.{1,5}/su)?.[0] ?? ''
  return (
    <span className="pointer-events-none flex min-w-0 flex-1 whitespace-pre" dir="ltr">
      {slash >= 0 && <span className="truncate text-muted">{path.slice(0, slash)}</span>}
      <span className={`flex shrink-0 ${slash < 0 ? 'max-w-full' : 'max-w-[calc(100%_-_3em)]'}`}>
        <span className="shrink-0">
          {slash >= 0 && '/'}
          {prefix}
        </span>
        <span className="truncate" dir="rtl">
          <bdi dir="ltr">{name.slice(prefix.length)}</bdi>
        </span>
      </span>
    </span>
  )
}

function BatchFilePreview({ files, label }: { files: GitFile[]; label: string }) {
  const [selected, setSelected] = useState(-1)
  return (
    <VirtualList
      count={files.length}
      label={label}
      rowHeight={26}
      maxHeight={260}
      selectedIndex={selected}
    >
      {(index) => {
        const { path, originalPath, status } = files[index]
        const full = originalPath ? `${originalPath} → ${path}` : path
        return (
          <div
            tabIndex={-1}
            data-tip={full}
            onFocus={() => setSelected(index)}
            className="mx-1 flex h-full cursor-text select-text items-center gap-1 rounded-row px-1 hover:bg-hover focus:bg-hover"
          >
            <FileStatusMark status={status} />
            <PreviewPath path={path} />
          </div>
        )
      }}
    </VirtualList>
  )
}

function preview(files: GitFile[], label: string, code?: string) {
  return {
    badge: (
      <span className="inline-flex items-center gap-1">
        <span className="min-w-5 rounded-full bg-muted/10 px-1.5 text-center text-xs font-medium tabular-nums text-muted">
          {files.length}
        </span>
        {code && (
          <>
            {' '}
            <FileStatusMark status={code} />
          </>
        )}
      </span>
    ),
    content: <BatchFilePreview files={files} label={label} />,
  }
}

// Both entry points pass the original statuses and rename sources to Git for validation.
function updateIndex(root: string, staged: boolean, files: GitFile[]) {
  const git = useGit.getState()
  const update = staged ? git.unstage : git.stage
  void update(
    root,
    files.map((file) => file.path),
    files,
  )
}

export function GitFileGroupActions({
  root,
  group: { kind, files },
  staged,
  disabled,
  onSelect,
}: {
  root: string
  group: FileGroup
  staged: boolean
  disabled: boolean
  onSelect: (files: GitFile[]) => void
}) {
  const t = useT()
  if (!('stage' in kind)) return null
  const primary = t(staged ? kind.unstage : kind.stage)
  const secondary = staged ? t('选中整组文件', { type: t(kind.label) }) : t(kind.discard)
  const discardIcon = discardDeletesFile(kind.code)
    ? 'trash'
    : kind.code === 'D'
      ? 'rotate-ccw'
      : 'undo'
  const button =
    'flex h-6 w-6 shrink-0 items-center justify-center rounded disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <>
      <button
        type="button"
        aria-label={primary}
        data-tip={primary}
        disabled={disabled}
        className={`${button} text-accent hover:bg-accent/10`}
        onClick={() => updateIndex(root, staged, files)}
      >
        <Icon name={staged ? 'minus' : 'plus'} size={16} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        aria-label={secondary}
        data-tip={secondary}
        disabled={!staged && disabled}
        className={`${button} ${staged ? 'text-muted hover:bg-hover hover:text-fg' : 'text-danger hover:bg-danger/10'}`}
        onClick={() => {
          if (staged) onSelect(files)
          else void useGit.getState().discardAllChanges(root, files, secondary)
        }}
      >
        <Icon name={staged ? 'list-check' : discardIcon} size={15} strokeWidth={1.8} />
      </button>
    </>
  )
}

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
    const { batches, all, existing } = gitFileBatches(files)
    function indexAction(files: GitFile[], label: string, code?: string): MenuItem {
      return {
        label,
        preview: preview(files, label, code),
        onClick: () => updateIndex(root, staged, files),
      }
    }
    const result = batches.map((batch) =>
      indexAction(batch.files, t(staged ? batch.unstage : batch.stage), batch.code),
    )
    if (existing)
      result.push(
        indexAction(existing, t(staged ? '取消暂存除新增外的改动' : '暂存除新增外的改动')),
      )
    if (!staged) {
      const discard = (files: GitFile[], label: string, code?: string): MenuItem => ({
        label,
        preview: preview(files, label, code),
        danger: !code,
        onClick: () => void useGit.getState().discardAllChanges(root, files, label),
      })
      result.push(
        { type: 'separator' },
        ...batches.map((batch) => discard(batch.files, t(batch.discard), batch.code)),
        { type: 'separator' },
      )
      if (existing) result.push(discard(existing, t('丢弃除新增外的改动')))
      result.push(discard(all, t('git.discardAllChanges')))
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
          tooltipOnOverflowOnly
          focusFirstOnOpen={menu.focusFirstOnOpen}
          items={items()}
          onClose={close}
        />
      )}
    </>
  )
}
