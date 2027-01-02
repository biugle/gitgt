import { refreshRemote } from '../lib/refreshRemote'
import { useGitComparison } from './useGitComparison'
import { isCompositionKey } from '../../../shared/keyboard'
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
import {
  api,
  errorCode,
  type GitPushSelection,
  type GitRepositoryRef,
  type GitRepositoryRefs,
} from '../lib/ipc'
import { GitSyncDirection, pushDirection, PushAddresses } from './GitSyncDirection'
import { useT, useLocale } from '../i18n'
import { useAiAvailable, aiLabel, attachAi, reviewAi } from '../../ai/entry'
import { useBranchPages } from '../lib/useBranchPages'
import { branchMutation, useGit, pushSelection, checkoutBranch } from '../store/git'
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
import { useDialogDismiss } from './useDialogDismiss'
import { GitDialogs, type GitDialog } from './GitDialogs'
import { branchContextMenuItems } from './branchContextMenu'
import {
  branchOnRemote,
  branchesOnRemote,
  remoteForRef,
  resolveRemoteChoice,
  watchRemoteChanges,
  invalidPushTarget,
  expectedFetchUrl,
} from '../lib/remoteBranches'
import { orderBranchesForDisplay } from '../lib/branchOrder'

const GitCleanupDialog = lazy(() => import('./GitCleanupDialog'))
type Draft = { selected: boolean; remote: string; track: boolean; inherited?: boolean }

function pushRowState(draft?: Draft): boolean | 'mixed' {
  return draft?.selected ? (draft.remote ? true : 'mixed') : false
}

function selectPushRow(ref: GitRepositoryRef, draft: Draft, selected: boolean): Draft {
  if (!selected && !ref.upstream) return { selected, track: false, remote: '' }
  if (selected && !draft.remote) return { selected, track: true, remote: ref.name }
  return { ...draft, selected }
}

function toggleTracking(ref: GitRepositoryRef, draft: Draft, track: boolean): Draft {
  // A local rename keeps the old upstream. Only reset an inherited, differently named target.
  if (!track && (!ref.upstream || (draft.inherited && draft.remote !== ref.name)))
    return { selected: draft.selected, track, remote: '' }
  return { ...draft, inherited: false, track, remote: draft.remote || (track ? ref.name : '') }
}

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
  const comparison = useGitComparison(root)
  const [pushSnapshot, setSnapshot] = useState<GitRepositoryRefs | null>(null),
    [choice, setRemote] = useState<string>(),
    [pushLoading, setLoading] = useState(true),
    [running, setRunning] = useState(false)
  const [tab, setTab] = useState<'create' | 'delete'>('create'),
    [name, setName] = useState(''),
    [checkout, setCheckout] = useState(true)
  const [cleanup, setCleanup] = useState<'branches' | 'organize' | null>(null)
  const [branchWorkflow, setBranchWorkflow] = useState<GitDialog | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [selected, setSelected] = useState(new Map<string, GitRepositoryRef>()),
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
      locateRequest.current = ''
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
    } finally {
      if (locateRequest.current === request) locateRequest.current = ''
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
    if (await checkoutBranch(root, ref)) {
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
    kind: 'checkoutAs' | 'rename' | 'merge' | 'rebase' | 'upstream',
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
  const alive = useRef(true)
  const refreshedRows = useRef<{
    remote: string
    destination?: string
    rows: Record<string, Draft>
    branches: Map<string, string>
  } | null>(null)
  const request = useRef(''),
    list = useRef<HTMLDivElement>(null)
  const title = t(mode === 'push' ? 'git.push' : 'git.graph.branchLabel'),
    locked = running || busy
  const remote = choice ?? ''
  const load = useCallback(
    async (preferred?: string, preserve?: typeof refreshedRows.current) => {
      if (mode === 'branches') {
        branchPages.refresh()
        void readWorktreeBranches()
        return
      }
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      const token = `repo-refs:${crypto.randomUUID()}`
      request.current = token
      setLoading(true)
      setViewport((current) => ({ ...current, top: 0 }))
      try {
        const value = await api.gitRepositoryRefs(root, token, true)
        if (request.current === token) {
          refreshedRows.current = preserve ?? null
          setSnapshot({ ...value })
          setRemote((current) =>
            resolveRemoteChoice(value.remotes, current, preferred, value.defaultPushRemote),
          )
        }
      } catch (error) {
        if (request.current === token) {
          setSnapshot(null)
          if (preferred !== undefined) setRemote(preferred)
        }
        if (request.current === token && errorCode(error) !== 'git.readCancelled')
          reportGitError(error, root, title)
      } finally {
        if (request.current === token) {
          request.current = ''
          setLoading(false)
        }
      }
    },
    [root, title, mode, branchPages.refresh, readWorktreeBranches],
  )
  useEffect(() => {
    alive.current = true
    if (mode === 'push') void load()
    return () => {
      alive.current = false
      if (request.current) {
        void api.gitCancelRead(request.current).catch(() => {})
        request.current = ''
      }
    }
  }, [load])
  const remoteNames = useMemo(
    () => new Set(snapshot?.remotes.map((r) => r.name)),
    [snapshot?.remotes],
  )
  const remoteBranches = useMemo(
    () => branchesOnRemote(pushSnapshot, remote),
    [pushSnapshot, remote],
  )
  useLayoutEffect(() => {
    if (!pushSnapshot) return
    // A refreshed snapshot can change both the destination and the force lease.
    setForce(false)
    setTags(false)
    const previous = refreshedRows.current
    refreshedRows.current = null
    const keep =
      previous?.remote === remote &&
      previous.destination ===
        pushSnapshot.remotes.find((item) => item.name === remote)?.push?.snapshot
    const next: Record<string, Draft> = Object.create(null)
    for (const ref of pushSnapshot.refs) {
      if (ref.kind !== 'local') continue
      const draft = keep ? previous.rows[ref.name] : undefined
      if (
        draft &&
        previous &&
        previous.branches.has(draft.remote) &&
        !remoteBranches.has(draft.remote)
      ) {
        // A pruned target must not silently turn into a new branch.
        next[ref.name] = { selected: draft.selected, remote: '', track: false }
        continue
      }
      if (draft && !draft.inherited) {
        next[ref.name] = draft
        continue
      }
      const upstream = branchOnRemote(ref.upstream, remote, remoteNames)
      next[ref.name] = {
        selected: draft?.selected ?? (!keep && ref.name === pushSnapshot.current),
        remote: upstream || (ref.upstream ? ref.name : ''),
        track: Boolean(upstream),
        inherited: Boolean(upstream),
      }
    }
    setDrafts(next)
  }, [pushSnapshot, remote, remoteNames, remoteBranches])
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
    if (mode === 'push') return watchRemoteChanges(root, choice, load)
  }, [mode, root, choice, load])
  const nested = !!cleanup || !!branchWorkflow || !!comparison.dialog
  const dismiss = useDialogDismiss(onClose, locked || nested)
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
    const query = search.toLowerCase()
    const visible = (snapshot?.refs ?? []).filter(
      (ref) =>
        (mode !== 'push' || ref.kind === 'local') &&
        (mode !== 'branches' || refFilter === 'all' || ref.kind === refFilter) &&
        (!query || ref.name.toLowerCase().includes(query)),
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
    if (
      mode !== 'branches' ||
      tab !== 'delete' ||
      !refs.length ||
      isCompositionKey(event.nativeEvent)
    )
      return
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
      mode === 'push'
        ? pushRowState(drafts[ref.name]) === true
        : !eligible(ref) || selected.has(id(ref)),
    )
  const loadedAll = refs.length > 0 && refs.every((ref) => !eligible(ref) || selected.has(id(ref)))
  const destinationLabel = (branch: string) =>
    branch && !remoteBranches.has(branch) ? t('git.repo.newRemoteBranch', { branch }) : branch
  const setAll = (targets: GitRepositoryRef[], checked: boolean) =>
    setSelected((current) => {
      const next = new Map(current)
      for (const ref of targets.filter(eligible)) {
        if (checked) next.set(id(ref), ref)
        else next.delete(id(ref))
      }
      return next
    })
  const updatePushRows = (
    targets: GitRepositoryRef[],
    change: (ref: GitRepositoryRef, draft: Draft) => Draft,
  ) =>
    setDrafts((current) => {
      const next = { ...current }
      for (const ref of targets) {
        const draft = current[ref.name]
        if (draft) next[ref.name] = change(ref, draft)
      }
      return next
    })
  const selectPushRows = (targets: GitRepositoryRef[], checked: boolean) =>
    updatePushRows(targets, (ref, draft) => selectPushRow(ref, draft, checked))
  const selection = [...selected.values()]
  // The footer and the write share the same selection, including rows hidden by search.
  const push = useMemo(() => {
    if (mode !== 'push' || !pushSnapshot || !remote) return
    const branches: GitPushSelection['branches'] = []
    const destinations = new Set<string>()
    for (const ref of pushSnapshot.refs) {
      const draft = drafts[ref.name]
      if (ref.kind !== 'local' || !draft?.selected) continue
      const target = draft.remote.trim()
      if (!target) return
      if (destinations.has(target)) return { error: '推送目标重复' as const, target }
      if (remoteForRef(`${remote}/${target}`, remoteNames) !== remote)
        return { error: 'error.git.remoteOverlap' as const, target }
      destinations.add(target)
      branches.push({
        local: ref.name,
        remote: target,
        sha: ref.sha,
        remoteSha: remoteBranches.get(target) ?? null,
        track: draft.track,
      })
    }
    return { branches }
  }, [mode, pushSnapshot, remote, drafts, remoteNames, remoteBranches])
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
      if (!preview || !push?.branches || !selectedRemote) return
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
          expectedUrl: expectedFetchUrl(selectedRemote),
          expectedPush: selectedRemote?.push?.snapshot,
          branches: push.branches,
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
        setSelected((current) => {
          const next = new Map(current)
          for (const key of result.completed) next.delete(key)
          return next
        })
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
  const selectedRemote = snapshot?.remotes.find((item) => item.name === remote)
  const canFetch = mode === 'push' && selectedRemote
  const refresh = async () => {
    if (!canFetch) return load()
    setRunning(true)
    setTags(false)
    setForce(false)
    try {
      await refreshRemote(root, canFetch)
      if (alive.current)
        await load(undefined, {
          remote,
          destination: canFetch.push?.snapshot,
          rows: drafts,
          branches: remoteBranches,
        })
    } finally {
      if (alive.current) setRunning(false)
    }
  }
  const invalidTarget = invalidPushTarget(selectedRemote)
  const urls =
    selectedRemote?.push?.urls ??
    (selectedRemote
      ? [selectedRemote.url.replace(/(https?:\/\/)[^/]*@/i, '$1').split(/[?#]/)[0]]
      : [])
  const preview =
    !loading && selectedRemote && !invalidTarget && push?.branches && (push.branches.length || tags)
      ? pushDirection(remote, push.branches, tags, urls.length)
      : undefined
  const issue =
    !loading && push?.error ? t(push.error, { target: `${remote}/${push.target}` }) : undefined
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={dismiss}
    >
      <div
        role="dialog"
        data-git-dialog
        inert={nested || undefined}
        aria-modal="true"
        aria-label={title}
        className="flex h-[580px] max-h-[88vh] w-[760px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={title}>
            {title}
          </h2>
          {mode === 'branches' ? (
            <>
              <button
                className={settingsButton + ' mr-2'}
                disabled={locked}
                onClick={() => setCleanup('organize')}
              >
                {t('分支整理')}
              </button>
              <button
                className={`${settingsButton} mr-2 text-danger`}
                disabled={locked}
                onClick={() => setCleanup('branches')}
                title={t('git.clearBranches')}
              >
                {t('git.clearBranches')}
              </button>
            </>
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
                  disabled={locked || loading || !snapshot?.remotes.length}
                  options={(snapshot?.remotes ?? []).map((item) => ({
                    id: item.name,
                    label: item.name,
                  }))}
                />
                <div className="min-w-0 flex-1 text-xs text-muted">
                  {invalidTarget ? (
                    <p className="text-danger">{t('error.git.invalidRemote')}</p>
                  ) : (
                    <PushAddresses key={remote} urls={urls} />
                  )}
                </div>
              </div>
            ) : null}
            {mode === 'push' && snapshot && !snapshot.remotes.length ? (
              <p className="text-xs text-muted">{t('error.git.noRemote')}</p>
            ) : null}
            <div className="flex min-w-0 items-center gap-2">
              <button
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-hover"
                disabled={locked || loading}
                onClick={() => void refresh()}
                title={t(canFetch ? 'git.repo.fetchSelected' : 'git.refreshTip')}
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
                    mode === 'push' ? selectPushRows(refs, checked) : setAll(localRefs, checked)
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
                          ? `${remoteForRef(ref.name, remoteNames) ?? ref.name.split('/')[0]}.`
                          : ''
                      const draft = drafts[ref.name]
                      const destination = draft?.remote ?? ''
                      const destinationExists = remoteBranches.has(destination)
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
                            checked={mode === 'push' ? pushRowState(draft) : selected.has(id(ref))}
                            disabled={locked || (mode === 'branches' && !eligible(ref))}
                            onChange={(checked) =>
                              mode === 'push'
                                ? selectPushRows([ref], checked)
                                : setAll([ref], checked)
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
                                valueLabel={destinationLabel(destination)}
                                disabled={locked}
                                onPick={(value) =>
                                  updatePushRows([ref], (branch, current) => ({
                                    selected: current.selected,
                                    remote: value,
                                    track: !branch.upstream || current.track,
                                  }))
                                }
                                options={() => {
                                  const names = new Set([ref.name, ...remoteBranches.keys()])
                                  if (destination) names.add(destination)
                                  return Array.from(names, (id) => ({
                                    id,
                                    label: destinationLabel(id),
                                  }))
                                }}
                              />
                              <span className="flex items-center justify-center">
                                <Checkbox
                                  label={t('git.repo.trackBranch', { branch: ref.name })}
                                  checked={draft?.track ?? false}
                                  disabled={locked}
                                  onChange={(checked) =>
                                    updatePushRows([ref], (branch, current) =>
                                      toggleTracking(branch, current, checked),
                                    )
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
                  disabled={locked || snapshot?.hasTags === false}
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
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-3">
          {preview && <GitSyncDirection preview={preview} />}
          {issue && (
            <span className="mr-auto min-w-0 truncate text-xs text-danger" title={issue}>
              {issue}
            </span>
          )}
          <button className={`${settingsButton} shrink-0`} disabled={locked} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.cancel')}>
              {t('common.cancel')}
            </span>
          </button>
          <button
            className={`${settingsButton} shrink-0 ${mode === 'push' ? `git-button-primary${force ? ' git-button-force-push-outline' : ''}` : tab === 'delete' && mode === 'branches' ? (force ? 'git-button-danger' : 'text-danger') : 'git-button-primary'}`}
            data-tip={preview?.tip ?? issue}
            aria-description={preview?.tip ?? issue}
            disabled={
              locked ||
              loading ||
              !snapshot ||
              (mode === 'push'
                ? !preview
                : tab === 'create'
                  ? !name.trim() || !snapshot.head
                  : !selection.length ||
                    (selection.some((ref) => ref.kind === 'remote') && !deleteRemote))
            }
            onClick={() => void submit()}
          >
            <span className="pointer-events-none min-w-0 truncate" title={submitLabel}>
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
                    upstream: t('设置上游'),
                    merge: t('git.mergeBranch'),
                    rebase: t('git.rebaseBranch'),
                    fetch: t('git.fetchBranch'),
                    pull: t('git.pull'),
                    delete: t('git.deleteBranch'),
                  },
                  showFetch: true,
                  showPull: true,
                  comparison: comparison.branchItem(menu.branch, snapshot?.current, snapshot?.head),
                  onJump: (branch) => void locate(branch),
                  onCheckout: (branch) => void switchBranch(branch),
                  onCheckoutAs: (branch) => openBranchWorkflow('checkoutAs', branch),
                  onCopy: (branch) => void copyText(branch.name, t('git.copyBranchName')),
                  onRename: (branch) => openBranchWorkflow('rename', branch),
                  onUpstream: (branch) => openBranchWorkflow('upstream', branch),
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
            kind={cleanup}
            onClose={() => setCleanup(null)}
            onChanged={() => {
              onChanged()
              branchPages.refresh()
            }}
          />
        </Suspense>
      ) : null}
      {comparison.dialog}
      {branchWorkflow ? (
        <GitDialogs
          dialog={branchWorkflow}
          onClose={() => setBranchWorkflow(null)}
          onChanged={() => {
            const branch = 'branch' in branchWorkflow ? branchWorkflow.branch : null
            if (branch) {
              const branchId = id(branch)
              setSelected((current) => {
                const next = new Map(current)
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
