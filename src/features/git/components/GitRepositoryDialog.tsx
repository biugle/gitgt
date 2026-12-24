import { createLayoutObserver } from '../../../shared/layout-observer'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { api, errorCode, type GitRepositoryRef, type GitRepositoryRefs } from '../lib/ipc'
import { useT, useLocale } from '../i18n'
import { useAiAvailable, aiLabel, attachAi, reviewAi } from '../../ai/entry'
import { useBranchPages } from '../lib/useBranchPages'
import { branchMutation, useGit, pushSelection } from '../store/git'
import { useUi } from '../store/ui'
import { reportGitError } from '../lib/gitErrors'
import { copyText } from '../lib/clipboard'
import { ContextMenu } from './ContextMenu'
import { Checkbox } from './Checkbox'
import { Picker } from './Picker'
import { Icon } from './Icon'
import {
  SettingsChoices,
  filterPicker,
  settingsButton,
  settingsInput,
  settingsPicker,
} from './SettingsControls'
import { jumpToGitCommit } from '../lib/gitGraphState'
import { dismissOnBackdrop } from './dialogBackdrop'
import { GitDialogs, type GitDialog } from './GitDialogs'
import { branchContextMenuItems } from './branchContextMenu'
import { orderBranchesForDisplay } from '../lib/branchOrder'

const GitCleanupDialog = lazy(() => import('./GitCleanupDialog'))
type Draft = { selected: boolean; remote: string; track: boolean }
const id = (ref: GitRepositoryRef) => `${ref.kind}:${ref.name}`
export function GitRepositoryDialog({
  root,
  mode,
  onClose,
  onChanged,
}: {
  root: string
  mode: 'push' | 'branches'
  onClose: () => void
  onChanged: () => void
}) {
  const aiEnabled = useAiAvailable()
  const locale = useLocale()
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [pushSnapshot, setSnapshot] = useState<GitRepositoryRefs | null>(null),
    [remote, setRemote] = useState(''),
    [pushLoading, setLoading] = useState(true),
    [running, setRunning] = useState(false)
  const [tab, setTab] = useState<'create' | 'delete'>('create'),
    [name, setName] = useState(''),
    [checkout, setCheckout] = useState(true)
  const [cleanup, setCleanup] = useState(false)
  const [branchWorkflow, setBranchWorkflow] = useState<GitDialog | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [tags, setTags] = useState(false),
    [force, setForce] = useState(false),
    [deleteRemote, setDeleteRemote] = useState(false)
  const [worktreeBranches, setWorktreeBranches] = useState<Set<string> | null>(null)
  const [search, setSearch] = useState(''),
    [refFilter, setRefFilter] = useState<'all' | 'local' | 'remote'>('all'),
    [viewport, setViewport] = useState({ top: 0, height: 240 })
  const [activeBranch, setActiveBranch] = useState('')
  const [menu, setMenu] = useState<{
    x: number
    y: number
    branch: GitRepositoryRef
    keyboardOpened?: boolean
    returnFocus?: HTMLElement
  } | null>(null)
  const branchPages = useBranchPages(
    root,
    mode === 'branches' ? search : '',
    false,
    mode === 'branches',
  )
  const selectedRecords = useRef(new Map<string, GitRepositoryRef>())
  const locateRequest = useRef('')
  const worktreeRequest = useRef(0)
  const readWorktreeBranches = useCallback(async () => {
    const request = ++worktreeRequest.current
    setWorktreeBranches(null)
    try {
      const worktrees = await api.gitWorktreeList(root)
      if (worktreeRequest.current === request)
        setWorktreeBranches(new Set(worktrees.map(({ branch }) => branch).filter(Boolean)))
    } catch (error) {
      if (worktreeRequest.current === request) reportGitError(error, root)
    }
  }, [root])
  useEffect(() => {
    if (mode !== 'branches') return
    void readWorktreeBranches()
    return () => {
      worktreeRequest.current += 1
    }
  }, [mode, readWorktreeBranches])
  useEffect(
    () => () => {
      if (locateRequest.current) void api.gitCancelRead(locateRequest.current).catch(() => {})
    },
    [root],
  )
  const locate = async (branch: GitRepositoryRef): Promise<boolean> => {
    if (locateRequest.current) void api.gitCancelRead(locateRequest.current).catch(() => {})
    const request = `branch-location:${crypto.randomUUID()}`
    locateRequest.current = request
    try {
      const sha = await api.gitBranchTip(root, branch.name, request, branch.kind)
      if (locateRequest.current !== request) return false
      jumpToGitCommit(root, sha, false, { name: branch.name, kind: branch.kind })
      return true
    } catch (error) {
      if (locateRequest.current === request && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root)
      return false
    }
  }
  const switchBranch = async (ref: GitRepositoryRef, skipConfirmation = false) => {
    if (locked) return
    if (ref.kind === 'local' && ref.name === snapshot?.current) {
      if (await locate(ref)) onClose()
      return
    }
    if (ref.kind === 'local' && ref.name !== snapshot?.current && worktreeBranches?.has(ref.name)) {
      reportGitError({ code: 'git.branchInUse' }, root)
      return
    }
    if (
      !skipConfirmation &&
      !(await useUi.getState().confirm({ title: t('git.checkoutBranch'), message: ref.name }))
    )
      return
    if (
      await branchMutation(
        root,
        'checkout',
        () => api.gitCheckout(root, ref.name, ref.kind),
        true,
        true,
        undefined,
        { condition: 'CHECKOUT' },
      )
    ) {
      onChanged()
      onClose()
    }
  }
  const requestBranchDelete = (ref: GitRepositoryRef) => {
    const branch = branchPages.data?.branches.find((item) => id(item) === id(ref))
    if (!branch || !eligible(ref)) return
    setBranchWorkflow({
      kind: 'delete',
      root,
      current: snapshot?.current ?? '',
      branch,
    })
  }
  const openBranchWorkflow = (
    kind: 'checkoutAs' | 'rename' | 'merge' | 'rebase',
    ref: GitRepositoryRef,
  ) => {
    if (
      kind === 'rename' &&
      ref.kind === 'local' &&
      ref.name !== snapshot?.current &&
      worktreeBranches?.has(ref.name)
    ) {
      reportGitError({ code: 'git.branchInUse' }, root)
      return
    }
    const branch = branchPages.data?.branches.find((item) => id(item) === id(ref))
    if (!branch) return
    setBranchWorkflow({ kind, root, current: snapshot?.current ?? '', branch })
  }
  const previousTop = useRef(0),
    previousRemoved = useRef(0),
    previousPrepended = useRef(0)
  const snapshot: GitRepositoryRefs | null =
    mode === 'push'
      ? pushSnapshot
      : branchPages.data
        ? {
            head: branchPages.data.head,
            current: branchPages.data.current,
            remotes: branchPages.data.remotes,
            tagSnapshot: '',
            refs: branchPages.data.branches.map(({ name, kind, sha, upstream }) => ({
              name,
              kind: kind as 'local' | 'remote',
              sha,
              upstream,
            })),
          }
        : null
  const loading = mode === 'push' ? pushLoading : branchPages.loading && !branchPages.data
  const request = useRef(''),
    list = useRef<HTMLDivElement>(null)
  const title = t(mode === 'push' ? 'git.push' : 'git.graph.branchLabel'),
    locked = running || busy
  const load = useCallback(async () => {
    if (mode === 'branches') {
      branchPages.refresh()
      void readWorktreeBranches()
      return
    }
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const token = `repo-refs:${crypto.randomUUID()}`
    request.current = token
    setLoading(true)
    try {
      const value = await api.gitRepositoryRefs(root, token)
      if (request.current === token) {
        setSnapshot(value)
        setRemote((current) =>
          value.remotes.some((item) => item.name === current)
            ? current
            : (value.remotes.find((item) => item.name === 'origin')?.name ??
              value.remotes[0]?.name ??
              ''),
        )
      }
    } catch (error) {
      if (request.current === token && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root, title)
    } finally {
      if (request.current === token) {
        request.current = ''
        setLoading(false)
      }
    }
  }, [root, title, mode, branchPages.refresh, readWorktreeBranches])
  useEffect(() => {
    if (mode === 'push') void load()
    return () => {
      if (request.current) {
        void api.gitCancelRead(request.current).catch(() => {})
        request.current = ''
      }
    }
  }, [load])
  useEffect(() => {
    if (!snapshot) return
    const next: Record<string, Draft> = {}
    for (const ref of snapshot.refs.filter((ref) => ref.kind === 'local')) {
      const upstream = ref.upstream.startsWith(`${remote}/`)
        ? ref.upstream.slice(remote.length + 1)
        : ''
      next[ref.name] = {
        selected: ref.name === snapshot.current,
        remote: upstream || (ref.upstream ? ref.name : ''),
        track: Boolean(upstream),
      }
    }
    setDrafts(next)
    if (mode === 'push')
      setSelected(
        (current) =>
          new Set([...current].filter((key) => snapshot.refs.some((ref) => id(ref) === key))),
      )
  }, [pushSnapshot, remote])
  useEffect(() => {
    const node = list.current
    if (!node) return
    const observer = createLayoutObserver(() =>
      setViewport((current) =>
        current.height === node.clientHeight ? current : { ...current, height: node.clientHeight },
      ),
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [mode, tab, loading])
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
    setViewport((current) => ({ ...current, top: 0 }))
  }, [search, tab, refFilter])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !locked &&
        !useUi.getState().confirmReq &&
        !document.querySelector('[data-context-menu]')
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [locked, onClose])
  useLayoutEffect(() => {
    const dropped = branchPages.removed - previousRemoved.current
    const added = branchPages.prepended - previousPrepended.current
    previousPrepended.current = branchPages.prepended
    previousRemoved.current = branchPages.removed
    if (list.current && dropped > 0)
      list.current.scrollTop = Math.max(0, list.current.scrollTop - dropped * 28)
    if (list.current && added > 0) list.current.scrollTop += added * 28
    previousTop.current = list.current?.scrollTop ?? 0
  }, [branchPages.removed, branchPages.prepended])
  const refs = useMemo(() => {
    const visible = (snapshot?.refs ?? []).filter(
      (ref) =>
        (mode !== 'push' || ref.kind === 'local') &&
        (mode !== 'branches' || refFilter === 'all' || ref.kind === refFilter) &&
        ref.name.toLowerCase().includes(search.toLowerCase()),
    )
    if (!snapshot?.current) return visible
    return orderBranchesForDisplay(
      visible,
      snapshot.current,
      mode === 'branches' ? worktreeBranches : null,
    )
  }, [snapshot, mode, search, refFilter, worktreeBranches])
  const openBranchContextMenu = (
    ref: GitRepositoryRef,
    trigger: HTMLElement,
    keyboardOpened: boolean,
    position?: { x: number; y: number },
    returnFocus = trigger,
  ) => {
    const rect = trigger.getBoundingClientRect()
    setMenu({
      x: position?.x ?? (keyboardOpened ? rect.right : rect.left),
      y: position?.y ?? rect.top,
      branch: ref,
      keyboardOpened,
      returnFocus: keyboardOpened ? returnFocus : undefined,
    })
  }
  const closeBranchContextMenu = () => {
    const target = menu?.keyboardOpened ? menu.returnFocus : undefined
    setMenu(null)
    if (target?.isConnected) target.focus({ preventScroll: true })
  }
  useEffect(() => {
    setActiveBranch((current) =>
      refs.some((ref) => id(ref) === current) ? current : refs[0] ? id(refs[0]) : '',
    )
  }, [refs])
  const highlightBranch = (index: number) => {
    const ref = refs[index]
    if (!ref || mode !== 'branches') return
    setActiveBranch(id(ref))
    const node = list.current
    if (!node) return
    const top = index * 28
    if (top < node.scrollTop) node.scrollTop = top
    else if (top + 28 > node.scrollTop + node.clientHeight)
      node.scrollTop = Math.max(0, top + 28 - node.clientHeight)
    setViewport((current) => ({ ...current, top: node.scrollTop }))
  }
  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (mode !== 'branches' || tab !== 'delete' || !refs.length) return
    const current = refs.findIndex((ref) => id(ref) === activeBranch)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      highlightBranch(
        Math.max(0, Math.min(refs.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))),
      )
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      highlightBranch(event.key === 'Home' ? 0 : refs.length - 1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const ref = refs[current]
      if (ref) void switchBranch(ref, true)
    } else if (
      event.key === 'ArrowLeft' &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      const ref = refs[current >= 0 ? current : 0]
      const target = ref
        ? [...(list.current?.querySelectorAll<HTMLElement>('[data-branch-ref]') ?? [])].find(
            (node) => node.dataset.branchRef === id(ref),
          )
        : undefined
      if (ref && target) {
        event.preventDefault()
        openBranchContextMenu(ref, target, true, undefined, event.currentTarget)
      }
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      const ref = refs[current]
      if (ref) void locate(ref)
    }
  }
  const eligible = (ref: GitRepositoryRef) =>
    !(
      ref.kind === 'local' &&
      (ref.name === snapshot?.current ||
        (mode === 'branches' &&
          tab === 'delete' &&
          (worktreeBranches === null || worktreeBranches.has(ref.name))))
    )
  const localRefs = refs.filter((ref) => ref.kind === 'local')
  const headerRefs = mode === 'push' ? refs : localRefs
  const all =
    headerRefs.length > 0 &&
    headerRefs.every((ref) =>
      mode === 'push' ? drafts[ref.name]?.selected : !eligible(ref) || selected.has(id(ref)),
    )
  const loadedAll = refs.length > 0 && refs.every((ref) => !eligible(ref) || selected.has(id(ref)))
  const remoteBranches = (snapshot?.refs ?? [])
    .filter((ref) => ref.kind === 'remote' && ref.name.startsWith(`${remote}/`))
    .map((ref) => ref.name.slice(remote.length + 1))
  const setAll = (targets: GitRepositoryRef[], checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      for (const ref of targets.filter(eligible)) {
        if (checked) {
          next.add(id(ref))
          selectedRecords.current.set(id(ref), ref)
        } else next.delete(id(ref))
      }
      return next
    })
  const update = (ref: GitRepositoryRef, change: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [ref.name]: { ...current[ref.name], ...change } }))
  const selectPushBranch = (ref: GitRepositoryRef, checked: boolean) => {
    const draft = drafts[ref.name]
    if (!ref.upstream) {
      update(
        ref,
        checked
          ? { selected: true, track: true, remote: draft?.remote || ref.name }
          : { selected: false, track: false, remote: '' },
      )
    } else update(ref, { selected: checked })
  }
  const selection =
    mode === 'push'
      ? (snapshot?.refs.filter((ref) => drafts[ref.name]?.selected) ?? [])
      : [...selectedRecords.current.values()].filter((ref) => selected.has(id(ref)))
  const submitLabel =
    mode === 'push'
      ? force
        ? t('git.forcePush')
        : t('git.push')
      : tab === 'create'
        ? t('git.repo.newBranch')
        : t('git.repo.deleteBranches')
  const submit = async () => {
    if (!snapshot || locked || loading) return
    if (mode === 'push') {
      if (
        force &&
        !(await useUi.getState().confirm({
          title: t('git.forcePush'),
          message: t('git.repo.forcePushConfirm'),
          danger: true,
        }))
      )
        return
      setRunning(true)
      const ok = await pushSelection(
        root,
        {
          remote,
          expectedUrl: snapshot.remotes.find((item) => item.name === remote)?.url ?? '',
          branches: selection.map((ref) => ({
            local: ref.name,
            remote: drafts[ref.name].remote.trim(),
            sha: ref.sha,
            remoteSha:
              snapshot.refs.find(
                (other) =>
                  other.kind === 'remote' &&
                  other.name === `${remote}/${drafts[ref.name].remote.trim()}`,
              )?.sha ?? null,
            track: drafts[ref.name].track,
          })),
          tags,
          force,
          tagSnapshot: snapshot.tagSnapshot,
        },
        () => {
          onChanged()
          onClose()
        },
      )
      setRunning(false)
      onChanged()
      if (ok) onClose()
    } else if (tab === 'create') {
      setRunning(true)
      const ok = await branchMutation(
        root,
        'branch',
        () =>
          api.gitHistoryAction(root, {
            action: 'branch',
            sha: snapshot.head,
            expectedHead: snapshot.head,
            name: name.trim(),
            checkout,
          }),
        checkout,
        true,
        undefined,
        checkout ? { condition: 'CHECKOUT' } : undefined,
      )
      setRunning(false)
      onChanged()
      if (ok) onClose()
    } else {
      if (
        !(await useUi.getState().confirm({
          title: t('git.repo.deleteBranches'),
          message: `${t('git.repo.deleteConfirm', { count: '\u0000', names: '' })
            .replace(/[ \t]*\n[ \t]*$/, '')
            .replace(
              '\u0000',
              String(selection.length),
            )}\n${t(deleteRemote ? 'git.repo.deleteRemoteBranches' : 'git.repo.keepRemoteBranches')}${force ? `\n${t('git.repo.forceDelete')}` : ''}`,
          danger: true,
          emphasis: [{ value: String(selection.length), className: 'font-bold text-danger' }],
          details: selection.map((ref) => ({
            label: ref.kind === 'remote' ? `${ref.name} (${t('git.repo.typeRemote')})` : ref.name,
            tone: ref.kind === 'remote' ? 'remote' : 'default',
          })),
        }))
      )
        return
      setRunning(true)
      let failure = false
      const ok = await branchMutation(root, 'delete-branches', async () => {
        const result = await api.gitDeleteSelection(root, selection, deleteRemote, force)
        setSelected(
          (current) => new Set([...current].filter((key) => !result.completed.includes(key))),
        )
        if (result.error) {
          failure = true
          reportGitError(result.error, root, title)
        }
      })
      setRunning(false)
      onChanged()
      if (ok && !failure) onClose()
      else void load()
    }
  }
  const start = Math.max(0, Math.floor(viewport.top / 28) - 6),
    end = Math.min(refs.length, Math.ceil((viewport.top + viewport.height) / 28) + 6)
  const url =
    snapshot?.remotes
      .find((item) => item.name === remote)
      ?.url.replace(/(https?:\/\/)[^/]*@/, '$1') ?? ''
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={(event) =>
        dismissOnBackdrop(event, onClose, !locked && !useUi.getState().confirmReq)
      }
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={title}
        className="flex h-[580px] max-h-[88vh] w-[760px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={title}>
            {title}
          </h2>
          {mode === 'branches' ? (
            <button
              className={`${settingsButton} mr-2 text-danger`}
              disabled={locked}
              onClick={() => setCleanup(true)}
              title={t('git.clearBranches')}
            >
              {t('git.clearBranches')}
            </button>
          ) : null}
          <button
            className="shrink-0 rounded p-1 hover:bg-hover"
            disabled={locked}
            onClick={onClose}
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        {mode === 'branches' ? (
          <div className="flex justify-center border-b border-line px-4 py-2">
            <SettingsChoices
              value={tab}
              options={[
                { value: 'create', label: t('git.repo.newBranch') },
                { value: 'delete', label: t('git.repo.deleteBranches') },
              ]}
              onChange={(value) => {
                setTab(value)
                setForce(false)
                setDeleteRemote(false)
              }}
              label={t('git.graph.branchLabel')}
              disabled={locked}
            />
          </div>
        ) : null}
        {loading && (mode === 'push' || tab === 'create') ? (
          <p className="p-4 text-xs text-muted">{t('diff.loading')}</p>
        ) : mode === 'branches' && tab === 'create' ? (
          <div className="flex-1 space-y-4 overflow-auto p-4 text-sm">
            <label className="block text-xs text-muted">
              {t('git.repo.currentBranch')}
              <p className="mt-1 rounded border border-line bg-bg px-2 py-2 text-fg">
                {snapshot?.current || snapshot?.head.slice(0, 8)}
              </p>
            </label>
            <label className="block text-xs text-muted">
              {t('git.graph.branchName')}
              <input
                autoFocus
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={name}
                disabled={locked}
                onChange={(event) => setName(event.target.value)}
                className={`${settingsInput} mt-1`}
              />
            </label>
            <label className="flex items-center gap-2">
              <Checkbox
                label={t('git.checkoutNewBranch')}
                checked={checkout}
                disabled={locked}
                onChange={setCheckout}
              />
              {t('git.checkoutNewBranch')}
            </label>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            {mode === 'push' ? (
              <div className="flex shrink-0 items-center gap-2">
                <Picker
                  label={t('git.repo.pushTo')}
                  value={remote}
                  onPick={setRemote}
                  disabled={locked}
                  options={(snapshot?.remotes ?? []).map((item) => ({
                    id: item.name,
                    label: item.name,
                  }))}
                />
                <span className="min-w-0 flex-1 truncate text-xs text-muted" title={url}>
                  {url}
                </span>
              </div>
            ) : null}
            {mode === 'push' && !snapshot?.remotes.length ? (
              <p className="text-xs text-muted">{t('error.git.noRemote')}</p>
            ) : null}
            <div className="flex min-w-0 items-center gap-2">
              <button
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-hover"
                disabled={locked}
                onClick={() => void load()}
                title={t('git.refreshTip')}
                aria-label={t('git.refreshTip')}
              >
                <Icon name="refresh" size={14} />
              </button>
              {mode === 'branches' ? (
                <Picker
                  label={t('git.repo.refFilter')}
                  hideLabel
                  className={`${filterPicker} w-[104px] shrink-0`}
                  value={refFilter}
                  disabled={locked}
                  onPick={(value) => setRefFilter(value as typeof refFilter)}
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
              ) : null}
              <input
                className={`${settingsInput} min-w-0 flex-1`}
                value={search}
                aria-label={t('branch.searchPlaceholder')}
                placeholder={t('branch.searchPlaceholder')}
                disabled={locked}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={onSearchKeyDown}
              />
              {mode === 'branches' && tab === 'delete' ? (
                <button
                  type="button"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={locked || !refs.some(eligible)}
                  onClick={() => setAll(refs, !loadedAll)}
                  aria-label={t('git.repo.selectLoaded')}
                  data-tip={t('git.repo.selectLoaded')}
                  title={t('git.repo.selectLoaded')}
                >
                  <Icon name="list-check" size={15} />
                </button>
              ) : null}
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-line">
              <div
                className={`grid h-8 shrink-0 items-center gap-2 border-b border-line bg-panel-alt px-2 text-xs font-semibold text-muted ${mode === 'push' ? 'grid-cols-[22px_minmax(0,1fr)_minmax(0,1fr)_48px]' : 'grid-cols-[22px_minmax(0,1fr)_minmax(80px,20%)]'}`}
              >
                <Checkbox
                  label={t(mode === 'push' ? 'git.repo.selectAll' : 'git.repo.selectLocalRefs')}
                  checked={all}
                  disabled={
                    locked || (mode === 'push' ? !headerRefs.length : !headerRefs.some(eligible))
                  }
                  onChange={(checked) =>
                    mode === 'push'
                      ? setDrafts((current) => {
                          const next = { ...current }
                          for (const ref of refs) {
                            const draft = next[ref.name]
                            next[ref.name] = !ref.upstream
                              ? checked
                                ? {
                                    ...draft,
                                    selected: true,
                                    track: true,
                                    remote: draft?.remote || ref.name,
                                  }
                                : { ...draft, selected: false, track: false, remote: '' }
                              : { ...draft, selected: checked }
                          }
                          return next
                        })
                      : setAll(localRefs, checked)
                  }
                />
                <span
                  className="min-w-0 truncate"
                  title={t(mode === 'push' ? 'git.repo.localBranch' : 'git.graph.branchName')}
                >
                  {t(mode === 'push' ? 'git.repo.localBranch' : 'git.graph.branchName')}
                </span>
                <span
                  className="min-w-0 truncate"
                  title={t(mode === 'push' ? 'git.repo.remoteBranch' : 'git.repo.type')}
                >
                  {t(mode === 'push' ? 'git.repo.remoteBranch' : 'git.repo.type')}
                </span>
                {mode === 'push' ? (
                  <span className="min-w-0 truncate text-center" title={t('git.repo.track')}>
                    {t('git.repo.track')}
                  </span>
                ) : null}
              </div>
              <div
                ref={list}
                className="min-h-0 flex-1 overflow-auto"
                onScroll={(event) => {
                  const node = event.currentTarget,
                    top = node.scrollTop
                  const upward = top < previousTop.current
                  const downward = top > previousTop.current
                  previousTop.current = top
                  if (
                    mode === 'branches' &&
                    downward &&
                    node.scrollTop + node.clientHeight >= node.scrollHeight - 1 &&
                    !branchPages.loading
                  )
                    void branchPages.loadMore()
                  if (
                    mode === 'branches' &&
                    upward &&
                    top <= 1 &&
                    branchPages.hasPrevious &&
                    !branchPages.loading
                  )
                    void branchPages.loadPrevious()
                  setViewport((current) =>
                    Math.floor(current.top / 28) === Math.floor(top / 28)
                      ? current
                      : { ...current, top },
                  )
                }}
              >
                <div className="relative" style={{ height: refs.length * 28 }}>
                  <div className="absolute inset-x-0" style={{ top: start * 28 }}>
                    {refs.slice(start, end).map((ref) => {
                      const type = t(
                        ref.kind === 'local' ? 'git.repo.typeLocal' : 'git.repo.typeRemote',
                      )
                      const source =
                        ref.kind === 'remote' && (snapshot?.remotes.length ?? 0) > 1
                          ? `${ref.name.split('/')[0]}.`
                          : ''
                      const destination = drafts[ref.name]?.remote ?? ''
                      const destinations = [
                        ...new Set([...remoteBranches, ...(destination ? [destination] : [])]),
                      ]
                      const destinationExists = remoteBranches.includes(destination)
                      const pushSelection = drafts[ref.name]?.selected ?? false
                      const selectionState: boolean | 'mixed' =
                        pushSelection && !ref.upstream && !drafts[ref.name]?.track
                          ? 'mixed'
                          : pushSelection
                      const onlyLocal = mode === 'branches' && ref.kind === 'local' && !ref.upstream
                      const usedByWorktree =
                        mode === 'branches' &&
                        ref.kind === 'local' &&
                        ref.name !== snapshot?.current &&
                        worktreeBranches?.has(ref.name) === true
                      const branchLabel = [
                        ref.name,
                        ...(onlyLocal ? [t('git.repo.onlyLocal')] : []),
                        ...(usedByWorktree ? [t('git.repo.usedByWorktree')] : []),
                      ].join(' ')
                      return (
                        <div
                          key={id(ref)}
                          data-branch-ref={id(ref)}
                          data-active={mode === 'branches' && id(ref) === activeBranch}
                          tabIndex={mode === 'branches' && tab === 'delete' ? 0 : undefined}
                          onFocus={() => {
                            if (mode === 'branches') setActiveBranch(id(ref))
                          }}
                          onKeyDown={(event) => {
                            if (
                              mode !== 'branches' ||
                              tab !== 'delete' ||
                              (event.target as Element).closest('button,input')
                            )
                              return
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              event.stopPropagation()
                              void switchBranch(ref, true)
                            } else if (event.key === 'ArrowLeft') {
                              event.preventDefault()
                              event.stopPropagation()
                              openBranchContextMenu(ref, event.currentTarget, true)
                            } else if (event.key === 'ArrowRight') {
                              event.preventDefault()
                              void locate(ref)
                            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                              event.preventDefault()
                              const current = refs.findIndex(
                                (candidate) => id(candidate) === id(ref),
                              )
                              const next =
                                refs[
                                  Math.max(
                                    0,
                                    Math.min(
                                      refs.length - 1,
                                      current + (event.key === 'ArrowDown' ? 1 : -1),
                                    ),
                                  )
                                ]
                              if (next)
                                Array.from(
                                  list.current?.querySelectorAll<HTMLElement>(
                                    '[data-branch-ref]',
                                  ) ?? [],
                                )
                                  .find((node) => node.dataset.branchRef === id(next))
                                  ?.focus()
                            }
                          }}
                          onClick={(event) => {
                            if (
                              mode === 'branches' &&
                              !(event.target as Element).closest('button,input')
                            ) {
                              setActiveBranch(id(ref))
                              void locate(ref)
                            }
                          }}
                          onDoubleClick={(event) => {
                            if (
                              mode === 'branches' &&
                              !(event.target as Element).closest('button,input')
                            ) {
                              setActiveBranch(id(ref))
                              void switchBranch(ref)
                            }
                          }}
                          onContextMenu={(event) => {
                            event.preventDefault()
                            openBranchContextMenu(ref, event.currentTarget, false, {
                              x: event.clientX,
                              y: event.clientY,
                            })
                          }}
                          className={`grid h-7 items-center gap-2 px-2 text-xs hover:bg-hover data-[active=true]:bg-active ${mode === 'push' ? 'grid-cols-[22px_minmax(0,1fr)_minmax(0,1fr)_48px]' : 'cursor-pointer grid-cols-[22px_minmax(0,1fr)_minmax(80px,20%)]'}`}
                        >
                          <Checkbox
                            label={branchLabel}
                            showTip={usedByWorktree}
                            checked={mode === 'push' ? selectionState : selected.has(id(ref))}
                            disabled={locked || (mode === 'branches' && !eligible(ref))}
                            onChange={(checked) =>
                              mode === 'push'
                                ? selectPushBranch(ref, checked)
                                : setSelected((current) => {
                                    const next = new Set(current)
                                    if (checked) {
                                      next.add(id(ref))
                                      selectedRecords.current.set(id(ref), ref)
                                    } else next.delete(id(ref))
                                    return next
                                  })
                            }
                          />
                          <span
                            className="flex min-w-0 items-center gap-1 overflow-hidden"
                            title={branchLabel}
                          >
                            <span
                              className={`min-w-0 truncate ${mode === 'branches' && ref.kind === 'remote' ? 'font-semibold text-danger/90' : ref.kind === 'local' && ref.name === snapshot?.current ? 'font-semibold text-fg' : ''}`}
                            >
                              {ref.name}
                            </span>
                            {onlyLocal ? (
                              <span className="shrink-0 whitespace-nowrap text-warning">
                                {t('git.repo.onlyLocal')}
                              </span>
                            ) : null}
                            {usedByWorktree ? (
                              <span className="shrink-0 whitespace-nowrap text-warning">
                                {t('git.repo.usedByWorktree')}
                              </span>
                            ) : null}
                          </span>
                          {mode === 'push' ? (
                            <>
                              <Picker
                                label={t('git.repo.destination', { branch: ref.name })}
                                searchable
                                selectedFirst
                                hideLabel
                                className={`${settingsPicker
                                  .replace('h-8', 'h-6')
                                  .replace('text-sm', 'text-xs')} w-full`}
                                valueClassName={
                                  destination && !destinationExists ? 'text-muted' : undefined
                                }
                                value={destination}
                                disabled={locked}
                                onPick={(value) =>
                                  update(ref, {
                                    remote: value,
                                    ...(!ref.upstream ? { track: true } : {}),
                                  })
                                }
                                options={destinations.map((branch) => ({
                                  id: branch,
                                  label:
                                    branch === destination && !destinationExists
                                      ? t('git.repo.newRemoteBranch', { branch })
                                      : branch,
                                }))}
                              />
                              <span className="flex items-center justify-center">
                                <Checkbox
                                  label={t('git.repo.trackBranch', { branch: ref.name })}
                                  checked={drafts[ref.name]?.track ?? false}
                                  disabled={locked}
                                  onChange={(checked) =>
                                    update(ref, {
                                      track: checked,
                                      ...(!checked && !ref.upstream
                                        ? { remote: '' }
                                        : checked && !drafts[ref.name]?.remote
                                          ? { remote: ref.name }
                                          : {}),
                                    })
                                  }
                                />
                              </span>
                            </>
                          ) : (
                            <span
                              className="min-w-0 truncate text-muted"
                              title={`${source}${type}`}
                            >
                              {source}
                              {type}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
            {mode === 'push' ? (
              <label className="flex items-center gap-2 text-xs">
                <Checkbox
                  checked={tags}
                  disabled={locked}
                  label={t('git.repo.pushTags')}
                  onChange={setTags}
                />
                {t('git.repo.pushTags')}
              </label>
            ) : null}
            {mode === 'branches' && tab === 'delete' ? (
              <label className="flex items-center gap-2 text-xs font-medium text-danger">
                <Checkbox
                  checked={deleteRemote}
                  disabled={
                    locked ||
                    !selection.length ||
                    !selection.some(
                      (ref) => ref.kind === 'remote' || (ref.kind === 'local' && ref.upstream),
                    )
                  }
                  label={t('git.repo.deleteRemoteBranches')}
                  onChange={setDeleteRemote}
                />
                {t('git.repo.deleteRemoteBranches')}
              </label>
            ) : null}
            <label className="flex items-center gap-2 text-xs font-medium text-danger">
              <Checkbox
                checked={force}
                disabled={
                  locked ||
                  (mode === 'branches' &&
                    tab === 'delete' &&
                    !selection.some((ref) => ref.kind === 'local'))
                }
                label={t(mode === 'push' ? 'git.forcePush' : 'git.repo.forceDelete')}
                onChange={setForce}
              />
              {t(mode === 'push' ? 'git.forcePush' : 'git.repo.forceDelete')}
            </label>
          </div>
        )}
        <div className="flex shrink-0 justify-end gap-2 border-t border-line px-4 py-3">
          <button className={settingsButton} disabled={locked} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} ${mode === 'push' ? `git-button-primary${force ? ' git-button-force-push-outline' : ''}` : tab === 'delete' && mode === 'branches' ? (force ? 'git-button-danger' : 'text-danger') : 'git-button-primary'}`}
            disabled={
              locked ||
              loading ||
              !snapshot ||
              (mode === 'push'
                ? !remote ||
                  (!selection.length && !tags) ||
                  selection.some((ref) => !drafts[ref.name]?.remote.trim())
                : tab === 'create'
                  ? !name.trim() || !snapshot.head
                  : !selection.length ||
                    (selection.some((ref) => ref.kind === 'remote') && !deleteRemote))
            }
            onClick={() => void submit()}
          >
            <span className="min-w-0 truncate" title={submitLabel}>
              {submitLabel}
            </span>
          </button>
        </div>
      </div>
      {menu ? (
        <ContextMenu
          {...menu}
          items={
            mode === 'branches'
              ? branchContextMenuItems({
                  branch: {
                    ...menu.branch,
                    current: menu.branch.kind === 'local' && menu.branch.name === snapshot?.current,
                  },
                  busy: locked,
                  aiAttach: aiEnabled
                    ? {
                        label: aiLabel(locale, '加入会话'),
                        onClick: (target) =>
                          attachAi(
                            root,
                            {
                              kind: 'branch',
                              revision: `refs/${target.kind === 'local' ? 'heads' : 'remotes'}/${target.name}`,
                            },
                            target.name,
                          ),
                      }
                    : undefined,
                  aiCompare: aiEnabled
                    ? {
                        label: aiLabel(locale, 'AI 分支对比'),
                        onClick: (branch) =>
                          reviewAi(
                            root,
                            {
                              kind: 'branch',
                              revision: `refs/${branch.kind === 'local' ? 'heads' : 'remotes'}/${branch.name}`,
                            },
                            aiLabel(locale, 'AI 分支对比'),
                            'compare',
                          ),
                      }
                    : undefined,
                  labels: {
                    jump: t('git.graph.jump'),
                    checkout: t('git.checkoutBranch'),
                    checkoutAs: t('git.checkoutAs'),
                    copy: t('git.copyBranchName'),
                    rename: t('git.renameBranch'),
                    merge: t('git.mergeBranch'),
                    rebase: t('git.rebaseBranch'),
                    fetch: t('git.fetchBranch'),
                    pull: t('git.pull'),
                    delete: t('git.deleteBranch'),
                  },
                  showFetch: true,
                  showPull: true,
                  onJump: (branch) => void locate(branch),
                  onCheckout: (branch) => void switchBranch(branch),
                  onCheckoutAs: (branch) => openBranchWorkflow('checkoutAs', branch),
                  onCopy: (branch) => void copyText(branch.name, t('git.copyBranchName')),
                  onRename: (branch) => openBranchWorkflow('rename', branch),
                  onMerge: (branch) => openBranchWorkflow('merge', branch),
                  onRebase: (branch) => openBranchWorkflow('rebase', branch),
                  onFetch: (branch) =>
                    void useGit.getState().fetchBranch(root, {
                      name: branch.name,
                      kind: branch.kind,
                    }),
                  onPull: (branch) =>
                    void useGit.getState().pullBranch(root, {
                      name: branch.name,
                      kind: branch.kind,
                    }),
                  canDelete: (branch) => eligible(branch),
                  onDelete: (branch) => requestBranchDelete(branch),
                })
              : [
                  {
                    label: t('git.copyBranchName'),
                    onClick: () => void copyText(menu.branch.name, t('git.copyBranchName')),
                  },
                ]
          }
          dismissOnHorizontalArrow={menu.keyboardOpened}
          focusFirstOnOpen
          onClose={closeBranchContextMenu}
        />
      ) : null}
      {cleanup ? (
        <Suspense fallback={null}>
          <GitCleanupDialog
            root={root}
            kind="branches"
            onClose={() => setCleanup(false)}
            onChanged={() => {
              onChanged()
              branchPages.refresh()
            }}
          />
        </Suspense>
      ) : null}
      {branchWorkflow ? (
        <GitDialogs
          dialog={branchWorkflow}
          onClose={() => setBranchWorkflow(null)}
          onChanged={() => {
            const branch = 'branch' in branchWorkflow ? branchWorkflow.branch : null
            if (branch) {
              const branchId = id(branch)
              selectedRecords.current.delete(branchId)
              setSelected((current) => {
                const next = new Set(current)
                next.delete(branchId)
                return next
              })
            }
            onChanged()
            branchPages.refresh()
          }}
        />
      ) : null}
    </div>
  )
}
