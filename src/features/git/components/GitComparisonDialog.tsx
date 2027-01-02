import { usePreviewSyntax } from './usePreviewSyntax'
import { type DiffView as FileView, GitDiffPicker, useDiffLayout } from './GitDiffPicker'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n'
import { useComparisonHistory } from './useComparisonHistory'
import {
  comparisonApi,
  comparisonPageSize,
  type GitCompareTarget,
  type GitComparison,
  type GitComparisonMode,
  type GitComparisonPage,
} from '../lib/gitComparison'
import { useGitRead } from '../lib/useGitRead'
import { useBranchPages } from '../lib/useBranchPages'
import { api, type GitFile } from '../lib/ipc'
import { isImagePath } from '../lib/gitImages'
import { budget, lightMemory } from '../lib/memoryBudget'
import { comparisonLabel, ComparisonOverview, ComparisonStats } from './ComparisonOverview'
import { GitToolDialog } from './GitToolDialog'
import { GitCommitPicker } from './GitCommitPicker'
import { GitGraphFiles } from './GitGraphFiles'
import { GitPatchPreview } from './GitPatchPreview'
import { useGitWhitespace } from './useGitWhitespace'
import { GitBlameView } from './GitBlameView'
import GitImagePreview from './GitImagePreview'
import { GitPreviewHeading, usePreviewFormatEnabled } from './GitFilePreviewTitle'
import { Icon } from './Icon'
import { Picker } from './Picker'
import { SettingsChoices, settingsInput, settingsPicker } from './SettingsControls'
import { VirtualList } from './VirtualList'

type Side = keyof GitComparison
type View = GitComparisonMode | 'worktree'
type Choice = 'branch' | 'tag' | 'commit'
const iconButton =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted transition-colors duration-fast hover:text-fg hover:bg-hover disabled:opacity-40'
const statusTone = (pending: boolean, error?: string) =>
  error ? 'text-danger' : pending ? 'git-motion-pending text-muted' : 'text-muted'
const nameOf = (ref: GitCompareTarget) =>
  ref.kind === 'worktree' ? '' : ref.kind === 'commit' ? ref.name.slice(0, 10) : ref.name
const includesWorktree = (pair: GitComparison) =>
  pair.from.kind === 'worktree' || pair.to.kind === 'worktree'

export function useComparisonView() {
  const [view, setView] = useState<FileView>('unified')
  const whitespace = useGitWhitespace(view !== 'blame')
  return { view, setView, whitespace }
}

export default function GitComparisonDialog({
  root,
  initial,
  onClose,
}: {
  root: string
  initial: GitComparison
  onClose: () => void
}) {
  const t = useT()
  const [pair, setPair] = useState(initial)
  const [mode, setMode] = useState<GitComparisonMode>('tips')
  // A worktree occupies one side temporarily. Restore that revision even after swapping.
  const [replaced, setReplaced] = useState<GitCompareTarget>()
  const [selectedPath, setSelectedPath] = useState<string>()
  const [picker, setPicker] = useState<{
    side: Side
    kind: Choice
    scope?: GitComparisonMode
    trigger: Element | null
  } | null>(null)
  useEffect(() => {
    const trigger = picker?.trigger
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [picker])
  const fileView = useComparisonView()
  const [cursor, setCursor] = useState({ offset: 0, snapshot: '' })
  const reset = (next: GitComparison, scope = mode) => {
    setPair(next)
    setMode(includesWorktree(next) ? 'tips' : scope)
    setCursor({ offset: 0, snapshot: '' })
  }
  const worktree = includesWorktree(pair)
  const view: View = worktree ? 'worktree' : mode
  const pick = (side: Side, value: GitCompareTarget) => {
    setPicker(null)
    if (value.kind === 'worktree') {
      if (worktree) return
      setReplaced(pair[side])
    }
    reset({ ...pair, [side]: value }, picker?.scope ?? mode)
  }
  const changeView = (next: View) => {
    if (next === view) return
    if (next === 'worktree') return pick('to', { kind: 'worktree' })
    if (!worktree) return reset(pair, next)
    const side = pair.from.kind === 'worktree' ? 'from' : 'to'
    if (replaced) return reset({ ...pair, [side]: replaced }, next)
    // Entry from a single commit or ref has no implicit second revision. Choose it explicitly.
    setPicker({ side, kind: 'branch', scope: next, trigger: document.activeElement })
  }
  const result = useGitRead(
    useCallback(
      (id: string) =>
        comparisonApi.files(root, id, pair, cursor.offset, cursor.snapshot, mode, {
          skipCounts: true,
        }),
      [root, pair, cursor, mode],
    ),
  )
  const page = result?.data
  const review = mode === 'base'
  const history = useComparisonHistory(root, page)
  const controls = (side: Side) => {
    const value = pair[side]
    const pinned = page?.resolved[side]
    const kind = value.kind === 'local' || value.kind === 'remote' ? 'branch' : value.kind
    const options = [
      { id: 'branch', label: t('git.graph.branchLabel') },
      { id: 'tag', label: t('git.graph.tagLabel') },
      { id: 'commit', label: t('git.graph.commitLabel') },
      ...(pair[side === 'from' ? 'to' : 'from'].kind === 'worktree'
        ? []
        : [{ id: 'worktree', label: t('diff.worktree') }]),
    ]
    const label = options.find((option) => option.id === kind)!.label
    const name = value.kind === 'worktree' ? label : value.name
    const type = value.kind === 'remote' ? t('git.repo.typeRemote') : label
    const description = t(side === 'from' ? 'git.compare.from' : 'git.compare.to', {
      name: value.kind === 'worktree' ? label : `${type} · ${name}`,
    })
    return (
      <Picker
        label={description}
        value=""
        options={options}
        onPick={(kind) =>
          kind === 'worktree'
            ? pick(side, { kind })
            : setPicker({ side, kind: kind as Choice, trigger: document.activeElement })
        }
        className={`${settingsPicker} min-w-0 flex-1`}
        trigger={
          <>
            <Icon
              name={
                kind === 'worktree'
                  ? 'monitor'
                  : kind === 'branch'
                    ? 'git-graph'
                    : kind === 'tag'
                      ? 'git-tag'
                      : 'git'
              }
              className={side === 'from' && review ? 'text-muted' : 'text-accent'}
              size={14}
            />
            {value.kind !== 'worktree' && (
              <span className="shrink-0 text-xs text-muted">{type}</span>
            )}
            <span className="min-w-0 flex-1 truncate text-left" title={name}>
              {nameOf(value) || name}
            </span>
            {pinned?.kind === 'commit' && value.kind !== 'commit' && (
              <bdi title={pinned.name} className="shrink-0 font-mono text-2xs text-muted">
                {pinned.name.slice(0, 8)}
              </bdi>
            )}
            <Icon name="chevron-down" size={11} />
          </>
        }
      />
    )
  }
  const pageButton = (next: boolean) => {
    const label = t(next ? 'git.tracking.next' : 'git.graph.previousPage')
    return (
      <button
        className={iconButton}
        title={label}
        aria-label={label}
        disabled={!page || (next ? !page.hasMore : !cursor.offset)}
        onClick={() =>
          page &&
          setCursor({
            snapshot: page.snapshot,
            offset: cursor.offset + (next ? comparisonPageSize : -comparisonPageSize),
          })
        }
      >
        <Icon name={next ? 'chevron-right' : 'chevron-left'} size={13} />
      </button>
    )
  }
  return (
    <div
      className="git-workspace fixed inset-0 z-[75]"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div inert={!!picker || undefined}>
        <GitToolDialog
          title={t('diff.compare')}
          headerActions={
            <>
              <SettingsChoices<View>
                label={t('diff.compare')}
                value={view}
                className="min-w-0 items-center rounded-control bg-hover p-0.5"
                onChange={changeView}
                options={[
                  {
                    value: 'tips',
                    label: t('git.compare.tips'),
                    tooltip: t('git.compare.endpoints'),
                  },
                  {
                    value: 'base',
                    label: t('git.compare.reviewTitle'),
                    tooltip: t('git.compare.base'),
                  },
                  { value: 'worktree', label: t('git.compare.workspaceTitle') },
                ]}
              />
              <button
                className={iconButton}
                aria-label={t('git.refreshTip')}
                title={t('git.refreshTip')}
                onClick={() => {
                  history.refresh()
                  reset(pair)
                }}
              >
                <Icon name="refresh" size={14} />
              </button>
            </>
          }
          wide
          fill
          scroll={false}
          onClose={onClose}
          footer={
            page && (
              <div className="mr-auto flex min-w-0 flex-1 items-center gap-3 text-xs">
                <ComparisonStats page={page} />
                {(page.hasMore || cursor.offset > 0) && (
                  <div className="ml-auto flex shrink-0 items-center gap-2 tabular-nums">
                    {pageButton(false)}
                    {cursor.offset + 1}–{cursor.offset + page.files.length} / {page.total}
                    {pageButton(true)}
                  </div>
                )}
              </div>
            )
          }
        >
          <div className="flex shrink-0 items-center gap-2">
            {controls('from')}
            <button
              className={iconButton}
              aria-label={t('git.compare.swap')}
              title={t('git.compare.swap')}
              onClick={() => reset({ from: pair.to, to: pair.from })}
            >
              <Icon name="replace" size={16} />
            </button>
            {controls('to')}
          </div>
          {page ? (
            <ComparisonResult
              history={history}
              fileView={fileView}
              page={page}
              root={root}
              pair={pair}
              selectedPath={selectedPath}
              onSelect={setSelectedPath}
              onClose={onClose}
            />
          ) : (
            <p role="status" className={statusTone(!result, result?.error)}>
              {result?.error || t('diff.loading')}
            </p>
          )}
        </GitToolDialog>
      </div>
      {picker &&
        (picker.kind === 'commit' ? (
          <GitCommitPicker
            root={root}
            onPick={(commit) => pick(picker.side, { kind: 'commit', name: commit.sha })}
            onClose={() => setPicker(null)}
          />
        ) : (
          <ReferencePicker
            root={root}
            key={picker.kind}
            tags={picker.kind === 'tag'}
            onKind={picker.scope ? (kind) => setPicker({ ...picker, kind }) : undefined}
            onPick={(target) => pick(picker.side, target)}
            onClose={() => setPicker(null)}
          />
        ))}
    </div>
  )
}

function ReferencePicker({
  root,
  tags,
  onKind,
  onPick,
  onClose,
}: {
  root: string
  tags: boolean
  onKind?: (kind: Choice) => void
  onPick: (target: GitCompareTarget) => void
  onClose: () => void
}) {
  const t = useT()
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const branches = useBranchPages(root, search, false, !tags)
  const limit = budget.gitGraphPage()
  const loadTags = useCallback(
    (id: string) => api.gitTagPage(root, id, offset, limit, search, 'local', lightMemory()),
    [root, offset, limit, search],
  )
  const page = useGitRead(tags ? loadTags : null, search ? 160 : 0)
  const refs: Exclude<GitCompareTarget, { kind: 'worktree' }>[] = tags
    ? (page?.data?.tags
        .filter((tag) => tag.commit)
        .map((tag) => ({ kind: 'tag', name: tag.name })) ?? [])
    : (branches.data?.branches ?? [])
  const label = t(tags ? 'git.tags.search' : 'branch.searchPlaceholder')
  const loading = tags ? !page : branches.loading
  return (
    <GitToolDialog
      title={t(onKind ? 'diff.compare' : tags ? 'git.graph.tagLabel' : 'git.graph.branchLabel')}
      headerActions={
        onKind && (
          <SettingsChoices<Choice>
            value={tags ? 'tag' : 'branch'}
            label={t('diff.compare')}
            onChange={onKind}
            options={[
              { value: 'branch', label: t('git.graph.branchLabel') },
              { value: 'tag', label: t('git.graph.tagLabel') },
              { value: 'commit', label: t('git.graph.commitLabel') },
            ]}
          />
        )
      }
      onClose={onClose}
      size="list"
      scroll={false}
      footer={
        tags &&
        (offset > 0 || page?.data?.hasMore) && (
          <div className="mr-auto flex gap-2">
            <button
              disabled={loading || !offset}
              aria-label={t('git.graph.previousPage')}
              title={t('git.graph.previousPage')}
              className={iconButton}
              onClick={() => setOffset(offset - limit)}
            >
              <Icon name="chevron-left" size={12} />
            </button>
            <button
              disabled={loading || !page?.data?.hasMore}
              aria-label={t('git.tracking.next')}
              title={t('git.tracking.next')}
              className={iconButton}
              onClick={() => setOffset(offset + limit)}
            >
              <Icon name="chevron-right" size={12} />
            </button>
          </div>
        )
      }
    >
      <input
        className={`${settingsInput} shrink-0`}
        value={search}
        placeholder={label}
        aria-label={label}
        onChange={(event) => {
          setSearch(event.target.value)
          setOffset(0)
        }}
      />
      {!refs.length ? (
        <p className={statusTone(loading, page?.error)}>
          {page?.error ||
            (loading ? t('git.loading') : t(tags ? 'git.tags.empty' : 'branch.noMatch'))}
        </p>
      ) : (
        <VirtualList
          count={refs.length}
          rowHeight={28}
          fill
          removedRows={branches.removed}
          prependedRows={branches.prepended}
          onStart={tags ? undefined : branches.loadPrevious}
          onEnd={tags ? undefined : branches.loadMore}
        >
          {(index) => {
            const { kind, name } = refs[index]
            return (
              <button
                className="flex h-full w-full items-center gap-2 rounded px-2 text-left transition-colors duration-fast hover:bg-hover"
                title={name}
                onClick={() => onPick({ kind, name })}
              >
                {!tags && (
                  <span className="shrink-0 text-muted">
                    {t(kind === 'remote' ? 'git.repo.typeRemote' : 'git.repo.typeLocal')}
                  </span>
                )}
                <span className="truncate" title={name}>
                  {name}
                </span>
              </button>
            )
          }}
        </VirtualList>
      )}
    </GitToolDialog>
  )
}
export function ComparisonResult({
  root,
  pair,
  page,
  direction,
  history,
  busy = false,
  fileView: { view, setView, whitespace },
  selectedPath,
  onSelect,
  onClose,
}: {
  root: string
  pair: GitComparison
  page: GitComparisonPage
  /** Embedded previews have no endpoint pickers. Keep both ends visible even for a zero count. */
  direction?: Record<Side, string>
  history?: ReturnType<typeof useComparisonHistory>
  busy?: boolean
  fileView: ReturnType<typeof useComparisonView>
  selectedPath?: string
  onSelect?: (path: string) => void
  onClose: () => void
}) {
  const t = useT()
  const [localPath, setLocalPath] = useState<string>()
  const file = page.files.find((item) => item.path === (selectedPath ?? localPath)) ?? page.files[0]
  const path = file?.path ?? ''
  const showEncoding = usePreviewFormatEnabled()
  const image = !!path && isImagePath(path)
  const preview = useMemo<GitComparison>(
    () =>
      page.mergeBase
        ? { from: { kind: 'commit', name: page.mergeBase }, to: page.resolved.to }
        : page.resolved,
    [page],
  )
  const load = useCallback(
    (id: string) => comparisonApi.diff(root, id, preview, path, whitespace.enabled, showEncoding),
    [root, preview, path, whitespace.enabled, showEncoding],
  )
  const result = useGitRead(path && !image ? load : null)
  const diff = result?.data
  const diffLayout = useDiffLayout(view)
  const syntax = usePreviewSyntax(image || diff?.binary ? undefined : path, root, preview, view)
  const tracked = page.files.filter((file) => file.status !== '??')
  const untracked = page.files.filter((file) => file.status === '??')
  const files = (items: typeof tracked) => (
    <GitGraphFiles
      files={items}
      readOnly
      revealSelected
      selected={path}
      onSelect={onSelect ?? setLocalPath}
    />
  )
  return (
    <>
      <ComparisonOverview
        root={root}
        page={page}
        pair={pair}
        history={history}
        direction={direction}
        busy={busy}
        onClose={onClose}
      />
      {!page.total ? (
        <div role="status" className="flex flex-1 items-center justify-center text-muted">
          {t(page.mergeBase ? '分支审查无净变化' : 'git.compare.same')}
        </div>
      ) : (
        <div className="git-motion-enter flex min-h-0 flex-1 overflow-hidden rounded border border-line">
          <div className="flex min-h-0 w-[30%] min-w-0 flex-col border-r border-line py-1">
            {tracked.length > 0 && files(tracked)}
            {untracked.length > 0 && (
              <>
                <div className="border-y border-line-soft px-2 py-1 text-muted">
                  {t('git.section.untracked')}
                </div>
                {files(untracked)}
              </>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-7 shrink-0 items-center gap-2 border-b border-line-soft px-2">
              <GitPreviewHeading
                file={file}
                format={showEncoding && diff && !diff.binary && !diff.truncated ? diff : undefined}
                syntax={syntax.control}
              />
              {!image && !diff?.binary && whitespace.control}
              {!image && !diff?.binary && (
                <GitDiffPicker direction={diffLayout.direction} value={view} onPick={setView} />
              )}
            </div>
            {image ? (
              <GitImagePreview key={path} root={root} rel={path} comparison={preview} />
            ) : !diff || diff.binary ? (
              <div role="status" className={`p-4 ${statusTone(!result, result?.error)}`}>
                {result?.error || t(diff?.binary ? 'diff.binary' : 'diff.loading')}
              </div>
            ) : view === 'blame' ? (
              <ComparisonBlame
                highlight={!!syntax.path}
                onSideChange={syntax.reset}
                key={path}
                root={root}
                file={file}
                preview={preview}
                labels={{
                  from: page.mergeBase
                    ? t('git.compare.common') + ' · ' + page.mergeBase.slice(0, 8)
                    : (direction?.from ?? comparisonLabel(pair, 'from', t)),
                  to: direction?.to ?? comparisonLabel(pair, 'to', t),
                }}
                patch={diff.patch}
                truncated={diff.truncated}
                busy={busy}
                onClose={onClose}
              />
            ) : (
              <GitPatchPreview
                key={path}
                patch={diff.patch}
                skipped={diff.truncated}
                onShowWhitespace={whitespace.showAll}
                highlightPath={syntax.path}
                {...diffLayout.patch}
              />
            )}
          </div>
        </div>
      )}
    </>
  )
}

// Blame is a single snapshot. Never read both files to paint the side selector.
function ComparisonBlame({
  highlight,
  onSideChange,
  root,
  file,
  preview,
  labels,
  patch,
  truncated,
  busy,
  onClose,
}: {
  root: string
  file: GitFile
  highlight: boolean
  onSideChange: () => void
  preview: GitComparison
  labels: Record<Side, string>
  patch: string
  truncated: boolean
  busy: boolean
  onClose: () => void
}) {
  const t = useT()
  const [preferred, setPreferred] = useState<Side>('to')
  // Untracked replacements can still have a version in the compared commit.
  const worktreeSide = preview.from.kind === 'worktree' ? 'from' : 'to'
  const only =
    file.status === 'A'
      ? 'to'
      : file.status === 'D'
        ? 'from'
        : file.status === '??' && (truncated || /^(?:new|deleted) file mode /m.test(patch))
          ? worktreeSide
          : null
  const side = only ?? preferred
  const target = preview[side]
  const option = (value: Side) => {
    const ref = preview[value]
    const revision = ref.kind === 'worktree' ? t('diff.worktree') : ref.name
    const name = labels[value]
    return {
      value,
      label: t(value === 'from' ? 'git.compare.from' : 'git.compare.to', { name }),
      tooltip: name === revision ? name : name + ' · ' + revision,
    }
  }
  const current = option(side)
  return (
    <>
      <div className="flex min-h-8 shrink-0 items-center border-b border-line-soft px-2 py-0.5 text-xs">
        {only ? (
          <span title={current.tooltip} className="truncate text-muted">
            {current.label}
          </span>
        ) : (
          <SettingsChoices<Side>
            label={t('diff.blame')}
            className="min-w-0 items-center [&_span]:truncate"
            value={side}
            options={[option('from'), option('to')]}
            onChange={(value) => {
              if (value !== side) onSideChange()
              setPreferred(value)
            }}
          />
        )}
      </div>
      <GitBlameView
        highlight={highlight}
        key={side}
        root={root}
        rel={side === 'from' ? file.originalPath || file.path : file.path}
        sha={target.kind === 'worktree' ? null : target.name}
        changedSide={side === 'from' ? 'old' : 'new'}
        patch={truncated ? undefined : patch}
        patchTruncated={truncated}
        disabled={busy}
        onNavigate={onClose}
      />
    </>
  )
}
