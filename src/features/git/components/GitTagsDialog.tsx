import { PushAddresses } from './GitSyncDirection'
import { useGitComparison } from './useGitComparison'
import { VirtualList } from './VirtualList'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitTag, type GitRemote } from '../lib/ipc'
import { useGitRead } from '../lib/useGitRead'
import { useT } from '../i18n'
import { budget, lightMemory } from '../lib/memoryBudget'
import { branchMutation, useGit } from '../store/git'
import { useUi } from '../store/ui'
import { reportGitError } from '../lib/gitErrors'
import { copyText } from '../lib/clipboard'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Icon } from './Icon'
import { Picker } from './Picker'
import { Checkbox } from './Checkbox'
import {
  SettingsChoices,
  filterPicker,
  settingsButton,
  settingsInput,
  settingsPicker,
} from './SettingsControls'
import { GitCommitPicker } from './GitCommitPicker'
import { jumpToGitCommit, type GitJumpRef } from '../lib/gitGraphState'
import { useDialogDismiss } from './useDialogDismiss'
import { GitDialogs, type GitDialog } from './GitDialogs'

const GitCleanupDialog = lazy(() => import('./GitCleanupDialog'))
const tagId = (tag: GitTag) => `${tag.kind}:${tag.remote ?? ''}:${tag.name}`
const tagJumpRef = (tag: GitTag): GitJumpRef =>
  tag.kind === 'remote'
    ? { name: `${tag.remote}/${tag.name}`, kind: 'remote-tag' }
    : { name: tag.name, kind: 'tag' }

export function GitTagsDialog({
  root,
  head,
  initialTarget,
  browse = false,
  onClose,
  onChanged,
}: {
  root: string
  head: string
  initialTarget?: string
  browse?: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [cleanup, setCleanup] = useState(false)
  const [deleteDialog, setDeleteDialog] = useState<Extract<
    GitDialog,
    { kind: 'deleteTag' }
  > | null>(null)
  const comparison = useGitComparison(root)
  const [tab, setTab] = useState<'add' | 'remove'>(browse ? 'remove' : 'add'),
    [name, setName] = useState(''),
    [target, setTarget] = useState(initialTarget ?? head),
    [push, setPush] = useState(false),
    [remote, setRemote] = useState(''),
    [remotes, setRemotes] = useState<GitRemote[]>([]),
    [picker, setPicker] = useState(false)
  const [tags, setTags] = useState<GitTag[]>([]),
    [selected, setSelected] = useState<Record<string, GitTag>>({}),
    [search, setSearch] = useState(''),
    [sourceFilter, setSourceFilter] = useState<'all' | 'local' | 'remote'>('all'),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false),
    [running, setRunning] = useState(false),
    [reload, setReload] = useState(0),
    [pushTarget, setPushTarget] = useState<GitTag | null>(null),
    [menu, setMenu] = useState<{ x: number; y: number; tag: GitTag } | null>(null)
  const [removedRows, setRemovedRows] = useState(0),
    [prependedRows, setPrependedRows] = useState(0),
    [hasPrevious, setHasPrevious] = useState(false)
  const windowOffset = useRef(0)
  const offset = useRef(0),
    request = useRef(''),
    generation = useRef(0),
    locked = busy || running
  useEffect(() => {
    let alive = true
    const requestId = `tags:${crypto.randomUUID()}`
    void api
      .gitRemotes(root, requestId, true)
      .then((remotes) => {
        if (alive) {
          setRemotes(remotes)
          setRemote((current) =>
            remotes.some((item) => item.name === current)
              ? current
              : (remotes.find((item) => item.name === 'origin')?.name ?? remotes[0]?.name ?? ''),
          )
        }
      })
      .catch((error) => {
        if (alive) reportGitError(error, root)
      })
    return () => {
      alive = false
      void api.gitCancelRead(requestId).catch(() => {})
    }
  }, [root, reload])
  const pushing = tab === 'add' ? push : Boolean(pushTarget)
  const readTargets = useCallback(
    (id: string) => api.gitPushTargets(root, remote, id),
    [root, remote],
  )
  const destinations = useGitRead(pushing && remote ? readTargets : null)
  const pushReady = Boolean(remote && destinations?.data?.snapshot)
  const urls = destinations?.data?.urls ?? []
  const remoteChoice =
    remotes.length > 1 ? (
      <Picker
        label={t('git.settings.remoteName')}
        hideLabel
        className={settingsPicker}
        value={remote}
        onPick={setRemote}
        disabled={locked || !pushing}
        options={remotes.map((item) => ({ id: item.name, label: item.name }))}
      />
    ) : pushing && remote ? (
      <span className="max-w-[35%] truncate text-xs text-muted" title={remote}>
        {remote}
      </span>
    ) : null
  const pushInfo =
    pushing && remote ? (
      <div className="px-4 py-1 text-xs text-muted" role="status">
        {destinations?.error ? (
          <p className="text-danger">{destinations.error}</p>
        ) : !destinations ? (
          t('diff.loading')
        ) : (
          <PushAddresses key={remote} urls={urls} />
        )}
      </div>
    ) : null
  const load = async (next: boolean, version: number, previous = false) => {
    if ((next || previous) && request.current) return
    const start = previous
      ? Math.max(0, windowOffset.current - budget.gitGraphPage())
      : next
        ? offset.current
        : 0
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const id = `tags:${crypto.randomUUID()}`
    request.current = id
    setLoading(true)
    try {
      const page = await api.gitTagPage(
        root,
        id,
        start,
        budget.gitGraphPage(),
        search,
        sourceFilter,
        lightMemory(),
      )
      if (generation.current !== version) return
      const rows = previous ? [...page.tags, ...tags] : next ? [...tags, ...page.tags] : page.tags
      const size = budget.gitGraphPage() * budget.gitGraphPages()
      const trim = Math.max(0, rows.length - size)
      if (previous) {
        windowOffset.current = start
        setPrependedRows((value) => value + page.tags.length)
      } else if (next) {
        windowOffset.current += trim
        if (trim) setRemovedRows((value) => value + trim)
      } else windowOffset.current = 0
      const kept = previous ? rows.slice(0, size) : rows.slice(-size)
      offset.current = windowOffset.current + kept.length
      setTags(kept)
      setHasPrevious(windowOffset.current > 0)
      setMore(previous ? trim > 0 || more : page.hasMore)
    } catch (error) {
      if (generation.current === version && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
    } finally {
      if (request.current === id) {
        request.current = ''
        setLoading(false)
      }
    }
  }
  useEffect(() => {
    const version = ++generation.current
    setTags([])
    setRemovedRows(0)
    setPrependedRows(0)
    setHasPrevious(false)
    windowOffset.current = 0
    setSelected({})
    setMore(false)
    const timer = setTimeout(() => {
      if (tab === 'remove') void load(false, version)
    }, 150)
    return () => {
      generation.current++
      clearTimeout(timer)
      if (request.current) {
        void api.gitCancelRead(request.current).catch(() => {})
        request.current = ''
      }
    }
  }, [root, search, sourceFilter, tab, reload])
  const nested = cleanup || picker || !!deleteDialog || !!comparison.dialog
  const dismiss = useDialogDismiss(onClose, locked || nested)
  const changed = () => {
    setReload((value) => value + 1)
    onChanged()
  }
  const remove = async (items: GitTag[]) => {
    if (!items.length || locked) return
    if (items.length === 1) {
      const tag = items[0]
      setDeleteDialog({
        kind: 'deleteTag',
        root,
        tag,
        deleteRemote: tag.kind === 'remote',
        remoteAvailable: tag.kind === 'remote' || remotes.length > 0,
      })
      return
    }
    const names = items.map((item) =>
      item.kind === 'remote' ? `${item.remote}/${item.name}` : item.name,
    )
    const summary = t('git.tags.removeConfirm', { count: '\u0000', names: '' })
      .replace(/[ \t]*\n[ \t]*$/, '')
      .replace('\u0000', String(items.length))
    const confirmation = await useUi.getState().confirmWithChoice({
      title: t('git.tags.remove'),
      message: summary,
      danger: true,
      confirmText: t('common.delete'),
      emphasis: [{ value: String(items.length), className: 'font-bold text-danger' }],
      details: items.map((item, index) => ({
        label: names[index],
        tone: item.kind === 'remote' ? 'remote' : 'default',
      })),
      choice: {
        label: t('git.tags.deleteRemote'),
        checked: false,
        required: items.some((item) => item.kind === 'remote'),
        disabled: remotes.length === 0,
      },
    })
    if (!confirmation.confirmed) return
    setRunning(true)
    try {
      if (
        await branchMutation(
          root,
          t('git.tags.remove'),
          () => api.gitDeleteTags(root, items, confirmation.choiceChecked),
          true,
        )
      )
        changed()
    } finally {
      setRunning(false)
    }
  }
  const tagAction = async (tag: GitTag, action: 'checkout' | 'push') => {
    if (locked || (action === 'push' && !pushReady)) return
    if (
      !(await useUi.getState().confirm({
        title: t(action === 'checkout' ? 'git.graph.checkout' : 'git.tags.push'),
        message: `${tag.name}${action === 'push' ? ` → ${remote}` : ''}`,
      }))
    )
      return
    setRunning(true)
    try {
      if (
        await branchMutation(
          root,
          t(action === 'checkout' ? 'git.graph.checkout' : 'git.tags.push'),
          async () =>
            api.gitTagAction(
              root,
              tag,
              action,
              action === 'push' ? remote : null,
              (await api.gitStatus(root)).head,
              action === 'push' ? destinations?.data?.snapshot : undefined,
            ),
          action === 'checkout',
        )
      ) {
        changed()
        setPushTarget(null)
        if (action === 'checkout') onClose()
      }
    } finally {
      setRunning(false)
    }
  }
  const add = async () => {
    if (locked || !name.trim() || !/^[a-f\d]{7,64}$/i.test(target) || (push && !pushReady)) return
    setRunning(true)
    try {
      const ok = await branchMutation(
        root,
        t('git.tags.add'),
        async () => {
          const result = await api.gitCreateTag(
            root,
            name.trim(),
            target,
            push ? remote : null,
            head,
            push ? destinations?.data?.snapshot : undefined,
          )
          if (result.pushError)
            reportGitError(
              result.pushError,
              root,
              t('git.tags.createdPushFailed', { name: result.tag.name }),
            )
        },
        true,
        true,
        undefined,
        { condition: 'ADD_TAG' },
      )
      if (ok) {
        changed()
        setName('')
        setPush(false)
        setTab('remove')
      }
    } finally {
      setRunning(false)
    }
  }
  const items: MenuItem[] = menu
    ? [
        {
          label: t('git.tags.copyName'),
          onClick: () => void copyText(menu.tag.name, t('git.tags.copyName')),
        },
        ...(menu.tag.kind === 'local' && menu.tag.commit
          ? [comparison.item({ kind: 'tag', name: menu.tag.name })]
          : []),
        {
          label: t('git.graph.checkout'),
          disabled: locked || !menu.tag.commit,
          onClick: () => void tagAction(menu.tag, 'checkout'),
        },
        {
          label: t('git.tags.push'),
          disabled: locked || !remotes.length,
          onClick: () => {
            setPushTarget(menu.tag)
          },
        },
        { type: 'separator' },
        {
          label: t('git.tags.remove'),
          disabled: locked,
          danger: true,
          onClick: () => void remove([menu.tag]),
        },
      ]
    : []
  const tagType = (tag: GitTag) => {
    const source = tag.kind === 'remote' && remotes.length > 1 ? `${tag.remote ?? ''}.` : ''
    return `${source}${t(tag.kind === 'local' ? 'git.repo.typeLocal' : 'git.repo.typeRemote')}`
  }
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={dismiss}
    >
      <div
        role="dialog"
        data-git-dialog
        inert={nested || undefined}
        aria-modal="true"
        aria-label={t('git.tags.title')}
        className="flex h-[540px] max-h-[88vh] w-[760px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={t('git.tags.title')}>
            {t('git.tags.title')}
          </h2>
          <button
            className={`${settingsButton} mr-2 text-danger`}
            disabled={locked}
            onClick={() => setCleanup(true)}
          >
            {t('git.clearTags')}
          </button>
          <button
            disabled={locked}
            aria-label={t('common.close')}
            onClick={onClose}
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        {!browse ? (
          <div className="flex justify-center border-b border-line p-3">
            <SettingsChoices
              label={t('git.tags.title')}
              value={tab}
              onChange={(value) => {
                setPushTarget(null)
                setTab(value)
              }}
              disabled={locked}
              options={[
                { value: 'add', label: t('git.tags.add') },
                { value: 'remove', label: t('git.tags.remove') },
              ]}
            />
          </div>
        ) : null}
        {tab === 'add' ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
            <label className="block text-xs text-muted">
              {t('git.graph.tagName')}
              <input
                autoFocus
                aria-label={t('git.graph.tagName')}
                className={`${settingsInput} mt-1`}
                maxLength={1024}
                value={name}
                disabled={locked}
                onChange={(event) => setName(event.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
            <div className="text-xs text-muted">
              <label htmlFor="git-tag-target">SHA</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="git-tag-target"
                  aria-label="SHA"
                  className={`${settingsInput} min-w-0 flex-1 font-mono`}
                  value={target}
                  disabled={locked}
                  maxLength={64}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(event) => setTarget(event.target.value.trim())}
                />
                <button
                  aria-label={t('git.tags.pickCommit')}
                  className={`${settingsButton} h-8 shrink-0 whitespace-nowrap`}
                  disabled={locked}
                  title={t('git.tags.pickCommit')}
                  onClick={() => setPicker(true)}
                >
                  <span className="min-w-0 truncate" title={t('git.tags.pickCommit')}>
                    {t('git.tags.pickCommit')}
                  </span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs">
                <Checkbox
                  label={t('git.tags.push')}
                  checked={push}
                  onChange={setPush}
                  disabled={locked || !remotes.length}
                />
                {t('git.tags.push')}
              </label>
              {remoteChoice}
            </div>
            {pushInfo}
          </div>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2 px-4 py-3">
              <button
                type="button"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
                disabled={locked || loading}
                onClick={() => {
                  setPushTarget(null)
                  setPush(false)
                  setRemote('')
                  setRemotes([])
                  setReload((value) => value + 1)
                }}
                title={t('git.refreshTip')}
                aria-label={t('git.refreshTip')}
              >
                <Icon name="refresh" size={14} className={loading ? 'animate-spin' : ''} />
              </button>
              <Picker
                label={t('git.repo.refFilter')}
                hideLabel
                className={`${filterPicker} w-[104px] shrink-0`}
                value={sourceFilter}
                disabled={locked}
                onPick={(value) => setSourceFilter(value as typeof sourceFilter)}
                options={(['all', 'local', 'remote'] as const).map((value) => ({
                  id: value,
                  label: t(
                    value === 'all'
                      ? 'git.repo.filterAll'
                      : value === 'local'
                        ? 'git.repo.typeLocal'
                        : 'git.repo.typeRemote',
                  ),
                }))}
              />
              <input
                className={`${settingsInput} min-w-0 flex-1`}
                aria-label={t('git.tags.search')}
                placeholder={t('git.tags.search')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {!browse ? (
                <button
                  type="button"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={locked || !tags.length}
                  aria-pressed={tags.length > 0 && tags.every((tag) => selected[tagId(tag)])}
                  aria-label={t('git.repo.selectLoaded')}
                  data-tip={t('git.repo.selectLoaded')}
                  title={t('git.repo.selectLoaded')}
                  onClick={() => {
                    const checked = !tags.every((tag) => selected[tagId(tag)])
                    setSelected((current) => {
                      const next = { ...current }
                      for (const tag of tags) {
                        const key = tagId(tag)
                        if (checked) next[key] = tag
                        else delete next[key]
                      }
                      return next
                    })
                  }}
                >
                  <Icon name="list-check" size={15} />
                </button>
              ) : null}
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="grid h-8 shrink-0 grid-cols-[22px_minmax(0,1fr)_minmax(80px,22%)_72px] items-center gap-2 border-y border-line bg-panel-alt px-4 text-xs font-semibold text-muted">
                {browse ? (
                  <span aria-hidden="true" />
                ) : (
                  <Checkbox
                    label={t('git.repo.selectLocalRefs')}
                    checked={
                      tags.some((tag) => tag.kind === 'local') &&
                      tags
                        .filter((tag) => tag.kind === 'local')
                        .every((tag) => Boolean(selected[tagId(tag)]))
                    }
                    disabled={locked || !tags.some((tag) => tag.kind === 'local')}
                    onChange={(checked) => {
                      setSelected((current) => {
                        const next = { ...current }
                        for (const tag of tags.filter((tag) => tag.kind === 'local')) {
                          const key = tagId(tag)
                          if (checked) next[key] = tag
                          else delete next[key]
                        }
                        return next
                      })
                    }}
                  />
                )}
                <span className="min-w-0 truncate" title={t('git.graph.tagName')}>
                  {t('git.graph.tagName')}
                </span>
                <span className="min-w-0 truncate" title={t('git.repo.type')}>
                  {t('git.repo.type')}
                </span>
                <span className="truncate text-right" title="SHA">
                  SHA
                </span>
              </div>
              <VirtualList
                count={tags.length}
                rowHeight={28}
                fill
                removedRows={removedRows}
                prependedRows={prependedRows}
                onStart={() => {
                  if (hasPrevious && !loading) void load(false, generation.current, true)
                }}
                onEnd={() => {
                  if (more && !loading) void load(true, generation.current)
                }}
                label={t('git.tags.title')}
              >
                {(index) => {
                  const tag = tags[index]
                  return (
                    <div
                      key={tagId(tag)}
                      className="grid h-7 cursor-pointer grid-cols-[22px_minmax(0,1fr)_minmax(80px,22%)_72px] items-center gap-2 px-4 hover:bg-hover"
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter')
                          jumpToGitCommit(root, tag.commit || tag.sha, false, {
                            ...tagJumpRef(tag),
                          })
                      }}
                      onClick={() =>
                        jumpToGitCommit(root, tag.commit || tag.sha, false, {
                          ...tagJumpRef(tag),
                        })
                      }
                      onDoubleClick={() => void tagAction(tag, 'checkout')}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        setMenu({ x: event.clientX, y: event.clientY, tag })
                      }}
                    >
                      {!browse ? (
                        <Checkbox
                          label={tag.name}
                          checked={Boolean(selected[tagId(tag)])}
                          disabled={locked}
                          onChange={(checked) =>
                            setSelected((current) => {
                              const next = { ...current }
                              const key = tagId(tag)
                              if (checked) next[key] = tag
                              else delete next[key]
                              return next
                            })
                          }
                        />
                      ) : (
                        <Icon name="git-tag" size={13} className="text-warning" />
                      )}
                      <span
                        className={`min-w-0 truncate text-xs ${tag.kind === 'remote' ? 'font-semibold text-danger/90' : ''}`}
                        title={tag.name}
                      >
                        {tag.name}
                      </span>
                      <span className="min-w-0 truncate text-2xs text-muted" title={tagType(tag)}>
                        {tagType(tag)}
                      </span>
                      <span
                        className="truncate text-right font-mono text-2xs text-muted"
                        title={tag.commit || tag.sha}
                      >
                        {(tag.commit || tag.sha).slice(0, 8)}
                      </span>
                    </div>
                  )
                }}
              </VirtualList>
              {loading ? (
                <p className="p-4 text-xs text-muted">{t('diff.loading')}</p>
              ) : !tags.length ? (
                <p className="p-4 text-xs text-muted">{t('git.tags.empty')}</p>
              ) : null}
            </div>
          </>
        )}
        {pushTarget && pushInfo}
        {pushTarget ? (
          <div className="flex items-center gap-2 border-t border-line p-3">
            <span className="min-w-0 flex-1 truncate text-xs" title={pushTarget.name}>
              {pushTarget.name}
            </span>
            {remoteChoice}
            <button
              className={settingsButton}
              disabled={locked}
              onClick={() => setPushTarget(null)}
            >
              <span className="min-w-0 truncate" title={t('common.cancel')}>
                {t('common.cancel')}
              </span>
            </button>
            <button
              className={settingsButton}
              disabled={locked || !pushReady}
              onClick={() => void tagAction(pushTarget, 'push')}
            >
              <span className="min-w-0 truncate" title={t('git.tags.push')}>
                {t('git.tags.push')}
              </span>
            </button>
          </div>
        ) : null}
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <button className={settingsButton} disabled={locked} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
          {!browse ? (
            <button
              className={`${settingsButton} ${tab === 'remove' ? 'text-danger' : 'git-button-primary'}`}
              disabled={
                locked ||
                (tab === 'add'
                  ? !name.trim() || !/^[a-f\d]{7,64}$/i.test(target) || (push && !pushReady)
                  : !Object.keys(selected).length)
              }
              onClick={() => void (tab === 'add' ? add() : remove(Object.values(selected)))}
            >
              <span
                className="min-w-0 truncate"
                title={t(tab === 'add' ? 'git.tags.add' : 'git.tags.remove')}
              >
                {t(tab === 'add' ? 'git.tags.add' : 'git.tags.remove')}
              </span>
            </button>
          ) : null}
        </div>
      </div>
      {cleanup ? (
        <Suspense fallback={null}>
          <GitCleanupDialog
            root={root}
            kind="tags"
            onClose={() => setCleanup(false)}
            onChanged={changed}
          />
        </Suspense>
      ) : null}
      {picker ? (
        <GitCommitPicker
          root={root}
          onClose={() => setPicker(false)}
          onPick={(commit) => {
            setTarget(commit.sha)
            setPicker(false)
          }}
        />
      ) : null}
      {deleteDialog ? (
        <GitDialogs
          dialog={deleteDialog}
          onClose={() => setDeleteDialog(null)}
          onChanged={() => {
            setSelected({})
            changed()
          }}
        />
      ) : null}
      {comparison.dialog}
      {menu ? <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} /> : null}
    </div>
  )
}
