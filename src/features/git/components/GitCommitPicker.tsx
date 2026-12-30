import { useEffect, useRef, useState } from 'react'
import { api, errorCode, errorText, type GitGraphCommit, type GitGraphPage } from '../lib/ipc'
import { budget, lightMemory } from '../lib/memoryBudget'
import { useT } from '../i18n'
import { reportGitError } from '../lib/gitErrors'
import { Icon } from './Icon'
import { settingsButton, settingsInput } from './SettingsControls'
import { useDialogDismiss } from './useDialogDismiss'

export function GitCommitPicker({
  root,
  onPick,
  onClose,
}: {
  root: string
  onPick: (commit: GitGraphCommit) => void
  onClose: () => void
}) {
  const t = useT(),
    [search, setSearch] = useState(''),
    [offset, setOffset] = useState(0),
    [attempt, setAttempt] = useState(0),
    [page, setPage] = useState<GitGraphPage | null>(null),
    [failure, setFailure] = useState(''),
    [loading, setLoading] = useState(true)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    let pending = false
    const id = `commit-picker:${crypto.randomUUID()}`
    setPage(null)
    setFailure('')
    setLoading(true)
    const timer = setTimeout(async () => {
      pending = true
      try {
        const page = await api.gitGraphPage(root, id, {
          scope: 'all',
          remote: true,
          ascending: false,
          search,
          offset,
          limit: budget.gitGraphPage(),
          snapshot: null,
          light: lightMemory(),
        })
        if (alive) setPage(page)
      } catch (error) {
        if (!alive) return
        setFailure(errorText(error) || t('common.unknownError'))
        if (errorCode(error) !== 'git.readCancelled') {
          reportGitError(error, root, t('git.tags.pickCommit'))
        }
      } finally {
        pending = false
        if (alive) setLoading(false)
      }
    }, 150)
    return () => {
      alive = false
      clearTimeout(timer)
      if (pending) void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, search, offset, attempt])
  const dismiss = useDialogDismiss(onClose, false, dialog)
  const action = failure ? t('common.retry') : t('common.loadMore')
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-5"
      onMouseDown={dismiss}
      data-shortcut-dialog
    >
      <div
        ref={dialog}
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.tags.pickCommit')}
        className="flex h-[440px] max-h-[85vh] w-[660px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line p-3">
          <input
            autoFocus
            className={settingsInput}
            aria-label={t('git.graph.search')}
            placeholder={t('git.graph.search')}
            value={search}
            onChange={(event) => {
              setOffset(0)
              setSearch(event.target.value)
            }}
          />
          <button aria-label={t('common.close')} title={t('common.close')} onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto py-1">
          {loading ? (
            <p role="status" className="p-3 text-xs text-muted">
              {t('diff.loading')}
            </p>
          ) : failure ? (
            <p role="alert" className="p-3 text-xs text-danger break-words">
              {failure}
            </p>
          ) : !page?.commits.length ? (
            <p role="status" className="p-3 text-xs text-muted">
              {t('git.graph.empty')}
            </p>
          ) : (
            page.commits.map((commit) => (
              <button
                key={commit.sha}
                className="flex h-7 w-full items-center gap-3 px-3 text-left text-xs hover:bg-hover"
                title={`${commit.subject}\n${commit.sha}`}
                onClick={() => onPick(commit)}
              >
                <span className="w-16 shrink-0 font-mono text-accent">
                  {commit.sha.slice(0, 8)}
                </span>
                <span className="min-w-0 flex-1 truncate">{commit.subject}</span>
                <span className="max-w-28 truncate text-muted">{commit.author}</span>
              </button>
            ))
          )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line p-3">
          <button
            className={settingsButton}
            aria-label={t('git.graph.previousPage')}
            data-tip={t('git.graph.previousPage')}
            disabled={loading || offset === 0}
            onClick={() => setOffset((value) => Math.max(0, value - budget.gitGraphPage()))}
          >
            <Icon name="chevron-left" size={12} />
          </button>
          <button
            className={settingsButton}
            disabled={loading || (!failure && !page?.hasMore)}
            onClick={() => {
              if (failure) setAttempt((value) => value + 1)
              else setOffset((value) => value + budget.gitGraphPage())
            }}
          >
            <span className="min-w-0 truncate" title={action}>
              {action}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
