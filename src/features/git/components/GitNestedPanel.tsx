import { VirtualList } from './VirtualList'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { api, errorCode, type GitNestedEntry } from '../lib/ipc'
import { useT } from '../i18n'
import { useGit, branchMutation } from '../store/git'
import { useUi } from '../store/ui'
import { reportGitError } from '../lib/gitErrors'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'
import { settingsButton, settingsInput } from './SettingsControls'
import { dismissOnBackdrop } from './dialogBackdrop'

export default function GitNestedPanel({
  root,
  kind,
  scrollParent,
}: {
  root: string
  kind: 'submodule' | 'subtree'
  scrollParent?: RefObject<HTMLDivElement | null>
}) {
  const t = useT(),
    busy = useGit((s) => Boolean(s.busy)),
    head = useGit((s) => s.statuses[root]?.head)
  const [entries, setEntries] = useState<GitNestedEntry[]>([]),
    [available, setAvailable] = useState(true),
    [loading, setLoading] = useState(true)
  const [menu, setMenu] = useState<{ x: number; y: number; entry: GitNestedEntry } | null>(null)
  const [draft, setDraft] = useState<{
    action: string
    path: string
    url: string
    branch: string
    expectedUrl: string | null
  } | null>(null)
  const request = useRef(''),
    alive = useRef(true)
  const load = useCallback(async () => {
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const id = `nested:${crypto.randomUUID()}`
    request.current = id
    setLoading(true)
    try {
      const value = await api.gitNestedList(root, id, kind)
      if (request.current === id) {
        setEntries(value.entries)
        setAvailable(value.available)
      }
    } catch (error) {
      if (request.current === id && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (request.current === id) {
        request.current = ''
        setLoading(false)
      }
    }
  }, [root, kind])
  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [load, head])
  const action = async (action: string, entry: GitNestedEntry) => {
    if (!head || busy) return
    if (
      action === 'remove' &&
      !(await useUi.getState().confirm({
        title: t('common.delete'),
        message: t('git.nestedRemoveConfirm', { path: entry.path }),
        danger: true,
      }))
    )
      return
    const ok = await branchMutation(
      root,
      `${kind}-${action}`,
      () =>
        api.gitNestedAction(root, {
          kind,
          action,
          path: entry.path,
          url: entry.url,
          branch: entry.branch,
          expectedHead: head,
          expectedUrl: entry.url,
        }),
      true,
    )
    if (ok && alive.current) await load()
  }
  const edit = (entry: GitNestedEntry, action: string) =>
    setDraft({
      action,
      path: entry.path,
      url: entry.url,
      branch: entry.branch || 'main',
      expectedUrl: entry.url,
    })
  const items = (entry: GitNestedEntry): MenuItem[] =>
    kind === 'submodule'
      ? [
          {
            label: t(entry.initialized ? 'git.submoduleUpdate' : 'git.submoduleInit'),
            disabled: busy,
            onClick: () => void action('update', entry),
          },
          {
            label: t('git.submoduleSync'),
            disabled: busy,
            onClick: () => void action('sync', entry),
          },
          {
            label: t('common.delete'),
            danger: true,
            disabled: busy,
            onClick: () => void action('remove', entry),
          },
        ]
      : [
          { label: t('common.edit'), disabled: busy, onClick: () => edit(entry, 'configure') },
          {
            label: t('git.pull'),
            disabled: busy || !entry.url,
            onClick: () => edit(entry, 'pull'),
          },
          {
            label: t('git.push'),
            disabled: busy || !entry.url,
            onClick: () => edit(entry, 'push'),
          },
          {
            label: t('git.subtreeSplit'),
            disabled: busy,
            onClick: () => edit(entry, 'split'),
          },
          {
            label: t('common.delete'),
            danger: true,
            disabled: busy,
            onClick: () => void action('remove', entry),
          },
        ]
  const submit = async () => {
    if (!draft || !head || busy) return
    const ok = await branchMutation(
      root,
      `${kind}-${draft.action}`,
      () => api.gitNestedAction(root, { ...draft, kind, expectedHead: head }),
      true,
    )
    if (ok && alive.current) {
      setDraft(null)
      await load()
    }
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !busy &&
        !useUi.getState().confirmReq &&
        !document.querySelector('[data-context-menu]')
      )
        setDraft(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [busy])
  const draftTitle = draft
    ? `${t(kind === 'submodule' ? 'git.submodules' : 'git.subtrees')} · ${t(draft.action === 'pull' ? 'git.pull' : draft.action === 'push' ? 'git.push' : draft.action === 'split' ? 'git.graph.branchLabel' : draft.action === 'configure' ? 'common.edit' : 'common.add')}`
    : ''
  return (
    <>
      <VirtualList
        count={entries.length}
        scrollParent={scrollParent}
        rowHeight={28}
        label={t(kind === 'submodule' ? 'git.submodules' : 'git.subtrees')}
      >
        {(index) => {
          const entry = entries[index]
          return (
            <button
              key={entry.path}
              className="flex h-7 w-full items-center gap-2 px-5 text-left text-xs text-muted hover:bg-hover hover:text-fg"
              title={`${entry.path}${entry.url ? `\n${entry.url}` : ''}`}
              onClick={(event) => setMenu({ entry, x: event.clientX, y: event.clientY })}
              onContextMenu={(event) => {
                event.preventDefault()
                setMenu({ entry, x: event.clientX, y: event.clientY })
              }}
            >
              <Icon name={kind} size={13} />
              <span className="min-w-0 flex-1 truncate">{entry.path}</span>
              {!entry.initialized ? <Icon name="warning" size={12} /> : null}
            </button>
          )
        }}
      </VirtualList>
      <button
        className="flex h-7 w-full items-center gap-2 px-5 text-left text-xs text-muted hover:bg-hover"
        disabled={busy || loading || !available}
        title={!available ? t('error.git.subtreeUnavailable') : undefined}
        onClick={() =>
          setDraft({ action: 'add', path: '', url: '', branch: '', expectedUrl: null })
        }
      >
        <Icon name="plus" size={12} />
        {t('common.add')}
      </button>
      {menu ? (
        <ContextMenu {...menu} items={items(menu.entry)} onClose={() => setMenu(null)} />
      ) : null}
      {draft ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4"
          onMouseDown={(event) => dismissOnBackdrop(event, () => setDraft(null), !busy)}
        >
          <form
            role="dialog"
            data-git-dialog
            aria-modal="true"
            aria-label={t(kind === 'submodule' ? 'git.submodules' : 'git.subtrees')}
            className="w-[460px] max-w-full space-y-3 rounded-dialog border border-line bg-bg p-4 shadow-dialog"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <h2 className="min-w-0 truncate text-md font-semibold" title={draftTitle}>
              {draftTitle}
            </h2>
            <label className="block text-sm">
              {t('git.settings.remoteUrl')}
              <input
                className={`${settingsInput} mt-1`}
                disabled={busy || draft.action === 'split'}
                maxLength={4096}
                required={draft.action !== 'split'}
                value={draft.url}
                onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              {t('git.path')}
              <input
                className={`${settingsInput} mt-1`}
                disabled={busy || draft.action !== 'add'}
                maxLength={4096}
                required
                value={draft.path}
                onChange={(e) => setDraft({ ...draft, path: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              {t(draft.action === 'split' ? 'git.repo.localBranch' : 'git.repo.remoteBranch')}
              <input
                className={`${settingsInput} mt-1`}
                disabled={busy}
                maxLength={200}
                required={kind === 'subtree'}
                value={draft.branch}
                onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={settingsButton}
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                <span className="min-w-0 truncate" title={t('common.cancel')}>
                  {t('common.cancel')}
                </span>
              </button>
              <button
                className={`${settingsButton} git-button-primary`}
                disabled={busy || !draft.path || (draft.action !== 'split' && !draft.url)}
              >
                <span className="min-w-0 truncate" title={t('common.ok')}>
                  {t('common.ok')}
                </span>
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  )
}
