import {
  chooseHistoryLine,
  previewHistory,
  workspaceSnapshot,
  type HistorySide,
} from '../lib/previewHistory'
import { useLineHistory } from './useLineHistory'
import { usePreviewSyntax } from './usePreviewSyntax'
import { GitDiffPicker, useDiffLayout, type DiffView } from './GitDiffPicker'
import { isCompositionKey } from '../../../shared/keyboard'
import { useGitConflictPreview } from '../lib/useGitConflictPreview'
import { useRepositoryView } from '../lib/repositoryView'
import { DEFAULT_REPOSITORY_VIEW, type FileViewMode } from '../../../shared/repository-views'
import { gitFileMenu } from '../lib/gitFileMenu'
import { editWorktreeFile, useEditorMenu } from '../lib/worktreeEditor'
import { expectedFetchUrl, invalidPushTarget } from '../lib/remoteBranches'
import { useGitFilePresence } from '../lib/useGitFilePresence'
import {
  gitFilesNavigation,
  saveGitFilesNavigation,
  navigationPathsFit,
} from '../lib/gitFilesState'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  api,
  errorCode,
  errorText,
  type GitFile,
  type GitOperationKind,
  type GitRemote,
  type GitRepositoryRef,
  type GitSigningConfig,
} from '../lib/ipc'
import { useGit, branchMutation, pushSelection, updateIndexFiles } from '../store/git'
import { useTabs } from '../store/tabs'
import { discardSnapshot } from '../store/git'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { useT, useLocale } from '../i18n'
import { useSettings } from '../store/settings'
import {
  AI_LOCATE_EVENT,
  aiLabel,
  attachAi,
  explainAiExcerpt,
  recordAiBehavior,
  reviewAi,
  checkAi,
  takeAiLocation,
  useAiRunning,
  useAiAvailable,
} from '../../ai/entry'
import { useCommitSuggestion } from '../../ai/commit-suggestion'
import { reportGitError } from '../lib/gitErrors'
import type { GitLineSelection } from '../lib/gitLineSelection'
import { GitFileViewPicker } from './GitFileViewPicker'
import { GitFileBatchMenu } from './GitFileBatchMenu'
import { GitStatusFiles } from './GitStatusFiles'
import { GitPatchPreview } from './GitPatchPreview'
import { useGitWhitespace } from './useGitWhitespace'
import type { PreviewFormat } from '../lib/ipc'
import { GitPreviewHeading, usePreviewFormatEnabled } from './GitFilePreviewTitle'
import { GitBlameView } from './GitBlameView'
import { GitCommitHistory } from './GitCommitHistory'
import { GitDialogs, type GitDialog } from './GitDialogs'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { Picker } from './Picker'
import { VirtualList } from './VirtualList'
import { Checkbox } from './Checkbox'
import { Icon } from './Icon'
import { Splitter } from './Splitter'
import { settingsInput, settingsButton, compactInput, Toggle } from './SettingsControls'
import { isImagePath } from '../lib/gitImages'
const ManualDiffDialog = lazy(() => import('./ManualDiffDialog'))
const GitConflictStages = lazy(() => import('./GitConflictStages'))
const GitConflictPreview = lazy(() => import('./GitConflictPreview'))
const GitImagePreview = lazy(() => import('./GitImagePreview'))
const operationLabel: Record<GitOperationKind, string> = {
  merge: 'git.op.merge',
  'cherry-pick': 'git.op.cherryPick',
  revert: 'git.op.revert',
  rebase: 'git.op.rebase',
  am: 'git.op.am',
}
type Selection = { staged: boolean; paths: string[]; anchor: string }
export function GitFilesPage({ root }: { root: string }) {
  const aiSettings = useSettings((state) => state.ai)
  const editorEnabled = useSettings((state) => state.builtinTextEditor)
  const showEncoding = usePreviewFormatEnabled()
  const aiEnabled = useAiAvailable()
  const conflictAiRunning = useAiRunning(root, 'conflict')
  const stagedAiRunning = useAiRunning(root, 'staged')
  const changesAiRunning = useAiRunning(root, 'changes')
  const aiLocale = useLocale()
  const aiT = (key: Parameters<typeof aiLabel>[1]) => aiLabel(aiLocale, key)
  const aiResolve = (paths: string[], blockId?: string) =>
    void import('../../ai/conflict').then(({ resolveWithAi }) =>
      resolveWithAi(root, paths, aiT('AI 处理'), blockId),
    )
  const { view: remembered, patch: rememberView } = useRepositoryView(root)
  const saved = gitFilesNavigation.get(root)
  const t = useT(),
    status = useGit((s) => s.statuses[root]),
    busy = useGit((s) => s.busy),
    epoch = useTabs((s) => s.diffEpoch[root] ?? 0)
  const currentBranch = useGit((state) =>
    state.branches[root]?.branches.find((branch) => branch.current && branch.kind === 'local'),
  )
  const identities = useGit((s) => s.identities[root]),
    temporary = useGit((s) => s.temporaryIdentities[root]),
    identity = temporary ?? identities?.effective
  const upstream = currentBranch?.upstream ?? ''
  const currentBranchName = currentBranch?.name ?? ''
  const untrackedBranch = Boolean(currentBranchName && !upstream)
  const pushTemplate = t('git.pushAfterCommitTo', { branch: '{branch}' }).split('{branch}')
  const newRemoteBranchTemplate = t('git.repo.newRemoteBranch', { branch: '{branch}' }).split(
    '{branch}',
  )
  const pushLabel = upstream
    ? t('git.pushAfterCommitTo', { branch: upstream })
    : t('git.pushAfterCommit')
  const [stagedMode, setStagedMode] = useState<FileViewMode>(
      saved?.stagedMode ?? remembered.stagedMode ?? 'list',
    ),
    [changesMode, setChangesMode] = useState<FileViewMode>(
      saved?.changesMode ?? remembered.changesMode ?? 'list',
    ),
    [search, setSearch] = useState(saved?.search ?? ''),
    [width, setWidth] = useState(saved?.width ?? 0.42),
    [upper, setUpper] = useState(saved?.upper ?? 0.48)
  const [requested, setRequested] = useState<{ path: string; staged: boolean; entry?: 1 | -1 }>({
      path: saved?.chosenPath ?? '',
      staged: saved?.chosenStaged ?? false,
    }),
    [selection, setSelection] = useState<Selection>(
      saved?.selection ?? { staged: false, paths: [], anchor: '' },
    )
  const selectedPaths = useMemo(() => new Set(selection.paths), [selection.paths])
  const [conflictIntent, setConflictIntent] = useState<Set<string>>(
      new Set(saved?.conflictIntent ?? []),
    ),
    [patch, setPatch] = useState(''),
    [format, setFormat] = useState<PreviewFormat>(),
    [previewError, setPreviewError] = useState(''),
    [loadedPreview, setLoadedPreview] = useState(''),
    [skipped, setSkipped] = useState(false),
    [loading, setLoading] = useState(false)
  const [lines, setLines] = useState<GitLineSelection[]>([]),
    [view, setView] = useState<DiffView>(saved?.diffView ?? 'unified')
  const term = search.toLowerCase()
  const filterFiles = useCallback(
    (files: GitFile[]) =>
      term ? files.filter((file) => file.path.toLowerCase().includes(term)) : files,
    [term],
  )
  const staged = useMemo(
    () =>
      filterFiles([
        ...(status?.staged ?? []),
        ...(status?.conflicts ?? []).filter((file) => conflictIntent.has(file.path)),
      ]),
    [status, conflictIntent, filterFiles],
  )
  const changes = useMemo(
    () =>
      filterFiles([
        ...(status?.conflicts ?? []).filter((file) => !conflictIntent.has(file.path)),
        ...(status?.changes ?? []),
        ...(status?.untracked ?? []),
      ]),
    [status, conflictIntent, filterFiles],
  )
  // Resolve every preview from the rows that passed the filter in this render.
  // A restored path, a moved file or a stale response must not expose actions
  // on a hidden file, even for one frame.
  const chosen = useMemo(() => {
    const own = requested.staged ? staged : changes
    const other = requested.staged ? changes : staged
    if (requested.path) {
      const match = own.find((file) => file.path === requested.path)
      if (match) return { file: match, staged: requested.staged, entry: requested.entry }
      const moved = other.find((file) => file.path === requested.path)
      if (moved) return { file: moved, staged: !requested.staged }
    }
    if (selectedPaths.size) {
      const selected = (selection.staged ? staged : changes).find((file) =>
        selectedPaths.has(file.path),
      )
      if (selected) return { file: selected, staged: selection.staged }
    }
    const first = changes[0] ?? staged[0]
    return first ? { file: first, staged: !changes.length } : null
  }, [requested, staged, changes, selectedPaths, selection.staged])
  useEffect(() => {
    if (!chosen || (requested.path === chosen.file.path && requested.staged === chosen.staged))
      return
    setRequested((current) =>
      current === requested ? { path: chosen.file.path, staged: chosen.staged } : current,
    )
  }, [chosen, requested])
  const image = chosen && isImagePath(chosen.file.path)
  const operationMessage = useRef(saved?.operationMessage ?? '')
  const [operationHooks, setOperationHooks] = useState(saved?.operationHooks)
  useEffect(() => {
    if (status && !status.operation) setOperationHooks(undefined)
  }, [Boolean(status), status?.operation?.kind])
  const [message, setMessage] = useState(saved?.message ?? ''),
    [amend, setAmend] = useState(saved?.amend ?? false),
    [skipHooks, setSkipHooks] = useState(saved?.skipHooks ?? false),
    [signOff, setSignOff] = useState(saved?.signOff ?? false),
    [sign, setSign] = useState(saved?.sign ?? false),
    [push, setPush] = useState(
      remembered.pushAfterCommit ?? DEFAULT_REPOSITORY_VIEW.pushAfterCommit,
    ),
    [forcePush, setForcePush] = useState(false)
  const {
    suggestion,
    regenerate,
    loading: suggestionLoading,
  } = useCommitSuggestion(root, status, epoch, aiSettings, Boolean(message), aiEnabled)
  // One checkout owns its choice and preview together: undefined is mixed, null is opted out.
  const [firstPushPlan, setFirstPushPlan] = useState<{
    branch: string
    remotes: GitRemote[]
    refs: GitRepositoryRef[]
    remote: string
    loading: boolean
  } | null>()
  const firstPushPlanRequest = useRef<{ id: string; preview: boolean } | null>(null)
  const activeFirstPushPlan =
    untrackedBranch && firstPushPlan?.branch === currentBranchName ? firstPushPlan : null
  const pushChecked: boolean | 'mixed' = untrackedBranch
    ? firstPushPlan === undefined
      ? 'mixed'
      : Boolean(activeFirstPushPlan)
    : push
  const shouldPushAfterCommit = forcePush || pushChecked === true
  const plannedRemote = activeFirstPushPlan?.remotes.find(
    (remote) => remote.name === activeFirstPushPlan.remote,
  )
  const plannedUrls = plannedRemote?.push?.urls
  const invalidFirstPush = invalidPushTarget(plannedRemote)
  const firstPushTarget = activeFirstPushPlan?.remote
    ? `${activeFirstPushPlan.remote}/${currentBranchName}`
    : ''
  const firstPushTargetRef = activeFirstPushPlan?.refs.find((ref) => ref.name === firstPushTarget)
  const firstPushTargetText = firstPushTargetRef
    ? firstPushTarget
    : `${newRemoteBranchTemplate[0]}${firstPushTarget}${newRemoteBranchTemplate
        .slice(1)
        .join('{branch}')}`
  const pushControlTitle =
    firstPushTarget && shouldPushAfterCommit
      ? `${pushTemplate[0]}${firstPushTargetText}${pushTemplate.slice(1).join('{branch}')}`
      : pushLabel
  const pushControlLabel =
    untrackedBranch && currentBranchName
      ? t('git.repo.firstPushTrack', { branch: currentBranchName })
      : pushLabel
  const [signing, setSigning] = useState<GitSigningConfig | null>(null)
  const [signingError, setSigningError] = useState('')
  useEffect(() => {
    let alive = true
    let id = ''
    const read = () => {
      if (id) void api.gitCancelRead(id).catch(() => {})
      id = `signing:${crypto.randomUUID()}`
      const current = id
      void api
        .gitSigningConfig(root, id)
        .then((value) => {
          if (alive && current === id) {
            setSigning(value)
            setSigningError('')
          }
        })
        .catch((error) => {
          if (alive && current === id) {
            setSigning(null)
            setSigningError(errorText(error))
          }
        })
    }
    read()
    window.addEventListener('gitgt:signing-changed', read)
    window.addEventListener('focus', read)
    return () => {
      alive = false
      window.removeEventListener('gitgt:signing-changed', read)
      window.removeEventListener('focus', read)
      if (id) void api.gitCancelRead(id).catch(() => {})
    }
  }, [root])
  const [manualDiff, setManualDiff] = useState(false)
  const [history, setHistory] = useState<{ x: number; y: number; anchor: HTMLElement } | null>(
      null,
    ),
    [options, setOptions] = useState<{ x: number; y: number; anchor: HTMLElement } | null>(null),
    [dialog, setDialog] = useState<GitDialog | null>(null)
  const [menu, setMenu] = useState<{
      file: GitFile
      staged: boolean
      x: number
      y: number
      anchor?: HTMLElement
    } | null>(null),
    container = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null),
    filesPanel = useRef<HTMLDivElement>(null)
  const exists = useGitFilePresence(root, menu?.file.path ?? null)
  const scrollPosition = useRef({
    staged: saved?.stagedScroll ?? 0,
    changes: saved?.changesScroll ?? 0,
    diff: saved?.diffScroll ?? 0,
  })
  const savedConflictPaths = useMemo(() => [...conflictIntent], [conflictIntent])
  const preventSuspend = useMemo(
    () =>
      !navigationPathsFit(selection.paths) ||
      !navigationPathsFit(savedConflictPaths) ||
      lines.length > 0 ||
      forcePush ||
      new TextEncoder().encode(message).length > 65536,
    [selection.paths, savedConflictPaths, message, lines.length, forcePush],
  )
  const cancelFirstPushRead = useCallback(() => {
    const request = firstPushPlanRequest.current
    firstPushPlanRequest.current = null
    if (request) void api.gitCancelRead(request.id).catch(() => {})
  }, [])
  useLayoutEffect(() => cancelFirstPushRead, [root, cancelFirstPushRead])
  useLayoutEffect(() => {
    // Let a post-commit check finish so a changed upstream can reopen Push for review.
    if (firstPushPlanRequest.current?.preview) cancelFirstPushRead()
    setFirstPushPlan(undefined)
    setForcePush(false)
  }, [root, currentBranchName, upstream, cancelFirstPushRead])
  const prepareFirstPushPlan = (branch: string) => {
    if (firstPushPlan?.branch === branch && !firstPushPlan.loading) return
    cancelFirstPushRead()
    const request = { id: `commit-push-plan:${crypto.randomUUID()}`, preview: true }
    firstPushPlanRequest.current = request
    setFirstPushPlan({ branch, remotes: [], refs: [], remote: '', loading: true })
    void api
      .gitRepositoryRefs(root, request.id, true)
      .then((snapshot) => {
        if (firstPushPlanRequest.current !== request) return
        const remote =
          snapshot.defaultPushRemote ||
          snapshot.remotes.find((item) => item.name === 'origin')?.name ||
          (snapshot.remotes.length === 1 ? snapshot.remotes[0].name : '')
        setFirstPushPlan({
          branch,
          remotes: snapshot.remotes,
          refs: snapshot.refs.filter(
            (ref) => ref.kind === 'remote' && ref.name.endsWith(`/${branch}`),
          ),
          remote,
          loading: false,
        })
      })
      .catch((error) => {
        if (firstPushPlanRequest.current !== request) return
        setFirstPushPlan(undefined)
        setForcePush(false)
        if (errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (firstPushPlanRequest.current === request) firstPushPlanRequest.current = null
      })
  }
  const navigation = useRef({
    message,
    operationMessage: operationMessage.current || undefined,
    operationHooks,
    amend,
    skipHooks,
    signOff,
    sign,
    push,
    stagedMode,
    changesMode,
    search,
    width,
    upper,
    chosenPath: chosen?.file.path ?? requested.path,
    chosenStaged: chosen?.staged ?? saved?.chosenStaged,
    diffView: view,
    selection,
    conflictIntent: savedConflictPaths,
    stagedScroll: scrollPosition.current.staged,
    changesScroll: scrollPosition.current.changes,
    diffScroll: scrollPosition.current.diff,
  })
  navigation.current = {
    message,
    operationMessage: operationMessage.current || undefined,
    operationHooks,
    amend,
    skipHooks,
    signOff,
    sign,
    push,
    stagedMode,
    changesMode,
    search,
    width,
    upper,
    chosenPath: chosen?.file.path ?? requested.path,
    chosenStaged: chosen?.staged ?? saved?.chosenStaged,
    diffView: view,
    selection,
    conflictIntent: savedConflictPaths,
    stagedScroll: scrollPosition.current.staged,
    changesScroll: scrollPosition.current.changes,
    diffScroll: scrollPosition.current.diff,
  }
  useEffect(
    () => () =>
      saveGitFilesNavigation(root, {
        ...navigation.current,
        stagedScroll: scrollPosition.current.staged,
        changesScroll: scrollPosition.current.changes,
        diffScroll: scrollPosition.current.diff,
      }),
    [root],
  )
  const conflictPaths = useMemo(
    () => new Set(status?.conflicts.map((file) => file.path) ?? []),
    [status?.conflicts],
  )
  const lineHistory = useLineHistory()
  const stagedRenames = useMemo(
    () =>
      new Map(
        status?.staged.flatMap((file) =>
          file.originalPath ? [[file.path, file.originalPath] as const] : [],
        ),
      ),
    [status?.staged],
  )
  const snapshotOf = (file: GitFile, staged: boolean, side: HistorySide) =>
    workspaceSnapshot(
      file,
      staged,
      conflictPaths.has(file.path),
      status?.head,
      side,
      stagedRenames.get(file.originalPath || file.path),
    )
  const chosenSide = chosen?.file.status === 'D' ? 'old' : 'new'
  const blameSnapshot = chosen && snapshotOf(chosen.file, chosen.staged, chosenSide)
  const historyActions = previewHistory(
    root,
    (side) => (chosen ? snapshotOf(chosen.file, chosen.staged, side) : undefined),
    lineHistory.open,
  )
  const aiPreview =
    aiEnabled && chosen
      ? {
          label: aiT('AI 总结'),
          run: (selection: string) =>
            explainAiExcerpt(
              root,
              {
                kind: chosen.staged ? 'staged' : 'changes',
                paths: [chosen.file.path],
              },
              aiT('AI 总结'),
              selection,
            ),
        }
      : undefined
  const [compareRoot, setCompareRoot] = useState<string>()
  const threeWay = compareRoot === root
  useEffect(() => {
    if (!threeWay || !status?.conflicts.length) setCompareRoot(undefined)
  }, [threeWay, status?.conflicts.length])
  const selectedConflict = status?.conflicts.find((file) => file.path === chosen?.file.path)
  const conflictFiles = useMemo(
    () => filterFiles(status?.conflicts ?? []),
    [status?.conflicts, filterFiles],
  )
  const crossFile = conflictFiles.some((file) => file !== selectedConflict)
  const [conflictView, setConflictView] = useState<{
    path: string
    mode: 'conflict' | typeof view
  }>()
  const activeView = selectedConflict
    ? conflictView?.path === selectedConflict.path
      ? conflictView.mode
      : 'conflict'
    : view
  const whitespace = useGitWhitespace(
    !!chosen && !selectedConflict && !image && activeView !== 'blame',
    true,
  )
  const previewKey = `${root}\0${chosen?.file.path ?? ''}\0${chosen?.staged}\0${whitespace.enabled}`
  const conflictPreview = useGitConflictPreview(root, selectedConflict, epoch)
  const navigateConflict = useRef<(direction: 1 | -1) => void>(null)
  const blockView = selectedConflict && (activeView === 'conflict' || activeView === 'unified')
  const diffLayout = useDiffLayout(activeView)
  const syntax = usePreviewSyntax(
    image || blockView ? undefined : chosen?.file.path,
    root,
    chosen?.staged,
    activeView,
  )
  const remaining =
    !image && !conflictPreview.data?.truncated ? (conflictPreview.data?.blocks.length ?? 0) : 0
  const readyConflicts = useMemo(
    () => new Set(conflictPreview.ready && selectedConflict ? [selectedConflict.path] : []),
    [conflictPreview.ready, selectedConflict],
  )
  const [aiLine, setAiLine] = useState<{ path: string; line: number } | null>(null)
  const revealPath =
    chosen && (chosen.entry || aiLine?.path === chosen.file.path) ? chosen.file.path : undefined
  useEffect(() => {
    const locate = () => {
      if (!status) return
      const location = takeAiLocation(root)
      if (!location) return
      const file =
        status?.staged.find((file) => file.path === location.path) ??
        status?.changes.find((file) => file.path === location.path) ??
        status?.untracked.find((file) => file.path === location.path)
      if (!file) return
      const isStaged = Boolean(status?.staged.some((item) => item.path === file.path))
      setSearch('')
      setRequested({ path: file.path, staged: isStaged })
      setSelection({ paths: [file.path], staged: isStaged, anchor: file.path })
      setAiLine({ path: file.path, line: location.line })
    }
    const listener = (event: Event) => {
      if ((event as CustomEvent<string>).detail === root) locate()
    }
    locate()
    window.addEventListener(AI_LOCATE_EVENT, listener)
    return () => window.removeEventListener(AI_LOCATE_EVENT, listener)
  }, [root, status])
  const locked = Boolean(busy),
    pendingIndex = useGit((s) => Boolean(s.indexPending[root]))
  useEffect(() => {
    void useGit.getState().loadIdentity(root)
  }, [root])
  useEffect(() => {
    if (!status) return
    const previous = operationMessage.current
    const pending = status.operation ? status.pendingMessage : ''
    if (pending && (!message || message === previous)) {
      operationMessage.current = pending
      setMessage(pending)
    } else if (!pending && previous) {
      operationMessage.current = ''
      setMessage((current) => (current === previous ? '' : current))
    }
    // Only actual operation changes inject defaults; editing or clearing the field remains a user choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, status?.operation?.kind, status?.pendingMessage])
  useEffect(() => {
    if (!amend || message.trim()) return
    let alive = true
    void api
      .gitLastMessage(root)
      .then((value) => {
        if (alive) setMessage((current) => (current.trim() ? current : value))
      })
      .catch((error) => reportGitError(error, root))
    return () => {
      alive = false
    }
  }, [amend, root])
  useEffect(() => {
    if (!status) return
    setConflictIntent((current) => {
      const paths = [...current].filter((path) => conflictPaths.has(path))
      return paths.length === current.size ? current : new Set(paths)
    })
  }, [status, conflictPaths])
  useEffect(() => {
    let alive = true
    const identity = previewKey
    if (loadedPreview !== identity) {
      setPatch('')
      setFormat(undefined)
      setSkipped(false)
      setPreviewError('')
    }
    setLines([])
    if (!chosen || image) {
      setLoadedPreview(identity)
      setLoading(false)
      return
    }
    const id = `status-diff:${crypto.randomUUID()}`
    setLoading(true)
    void api
      .gitDiffFull(
        root,
        chosen.file.path,
        chosen.staged && !conflictPaths.has(chosen.file.path),
        conflictPaths.has(chosen.file.path),
        true,
        id,
        whitespace.enabled,
        showEncoding,
      )
      .then((result) => {
        if (alive) {
          setPreviewError('')
          setPatch(result.patch)
          setFormat({ encoding: result.encoding, eol: result.eol })
          setSkipped(result.truncated || result.binary)
        }
      })
      .catch((error) => {
        if (!alive) return
        // A failed refresh must not re-enable hunk actions on the previous patch.
        setPreviewError(
          errorCode(error) === 'git.readCancelled'
            ? t('error.git.readCancelled')
            : errorText(error) || t('error.git.readFailed'),
        )
        setPatch('')
        setSkipped(false)
        if (errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) {
          setLoadedPreview(identity)
          setLoading(false)
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [
    root,
    chosen?.file.path,
    chosen?.staged,
    epoch,
    status?.head,
    conflictPaths,
    showEncoding,
    whitespace.enabled,
  ])
  useEffect(() => setLines([]), [activeView])
  const select = (
    file: GitFile,
    isStaged: boolean,
    event: Pick<React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>,
    visiblePaths?: string[],
  ) => {
    setRequested({ path: file.path, staged: isStaged })
    let paths = [file.path],
      anchor = file.path
    if (visiblePaths && event.shiftKey && selection.staged === isStaged && selection.anchor) {
      const left = visiblePaths.indexOf(selection.anchor),
        right = visiblePaths.indexOf(file.path)
      if (left >= 0 && right >= 0) {
        paths = visiblePaths.slice(Math.min(left, right), Math.max(left, right) + 1)
        anchor = selection.anchor
      }
    } else if ((event.ctrlKey || event.metaKey) && selection.staged === isStaged) {
      const next = new Set(selection.paths)
      if (next.has(file.path)) next.delete(file.path)
      else next.add(file.path)
      paths = [...next]
      anchor = selection.anchor || file.path
    }
    setSelection({ staged: isStaged, paths, anchor })
  }
  const selectFiles = (files: GitFile[], isStaged: boolean) => {
    const paths = files.map((file) => file.path)
    setSelection({ staged: isStaged, paths, anchor: paths[0] ?? '' })
    if (
      files.length &&
      (!chosen || chosen.staged !== isStaged || !paths.includes(chosen.file.path))
    )
      setRequested({ path: files[0].path, staged: isStaged })
  }
  const toggle = (files: GitFile[], isStaged: boolean) => {
    if (locked) return
    const conflicted = files.filter((file) => conflictPaths.has(file.path))
    if (conflicted.length)
      setConflictIntent((current) => {
        const next = new Set(current)
        for (const file of conflicted) {
          if (isStaged) next.delete(file.path)
          else next.add(file.path)
        }
        return next
      })
    const normal = files.filter((file) => !conflictPaths.has(file.path))
    void updateIndexFiles(root, normal, isStaged)
  }
  const toggleFile = (file: GitFile, isStaged: boolean) => {
    const batch =
      selection.staged === isStaged && selectedPaths.has(file.path)
        ? (isStaged ? staged : changes).filter((item) => selectedPaths.has(item.path))
        : [file]
    toggle(batch, isStaged)
  }
  const openMenu = (
    file: GitFile,
    isStaged: boolean,
    x: number,
    y: number,
    anchor?: HTMLElement,
  ) => {
    if (selection.staged !== isStaged || !selectedPaths.has(file.path))
      setSelection({ staged: isStaged, paths: [file.path], anchor: file.path })
    setRequested({ path: file.path, staged: isStaged })
    setMenu({ file, staged: isStaged, x, y, anchor })
  }
  const rebasing = status?.operation?.kind === 'rebase'
  const currentSideLabel = t(rebasing ? 'git.resolveRebaseTarget' : 'git.resolveCurrent'),
    incomingSideLabel = t(rebasing ? 'git.resolveRebaseCommit' : 'git.resolveIncoming')
  const moveConflictFile = (direction: 1 | -1) => {
    if (!selectedConflict || !crossFile) return
    const index = conflictFiles.indexOf(selectedConflict)
    const count = conflictFiles.length
    const file =
      conflictFiles[
        index < 0 ? (direction === 1 ? 0 : count - 1) : (index + direction + count) % count
      ]
    const staged = conflictIntent.has(file.path)
    setRequested({ path: file.path, staged, entry: direction })
    setSelection({ staged, paths: [file.path], anchor: file.path })
    setConflictView({ path: file.path, mode: activeView })
  }
  const jumpPending = conflictPreview.refreshing || loadedPreview !== previewKey
  const conflictJump = (
    direction: -1 | 1,
    label: string,
    icon: 'locate' | 'arrow-up' | 'arrow-down',
  ) => (
    <button
      type="button"
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-fg hover:bg-hover aria-disabled:opacity-40"
      aria-label={label}
      data-tip={label}
      aria-disabled={jumpPending}
      onClick={() => {
        if (jumpPending) return
        if (remaining) navigateConflict.current?.(direction)
        else moveConflictFile(direction)
      }}
    >
      <Icon name={icon} size={15} />
    </button>
  )
  const resolve = async (
    file: GitFile,
    strategy: 'ours' | 'theirs' | 'both',
    region?: import('../lib/ipc').GitConflictSelection,
  ) => {
    if (
      status?.operation?.kind === 'rebase' &&
      !(await useUi
        .getState()
        .confirm({ title: t('git.resolveConflictTitle'), message: t('git.conflictRebaseSides') }))
    )
      return
    await branchMutation(
      root,
      'resolve-conflict',
      () => api.gitResolveConflict(root, file.path, strategy, region),
      true,
    )
  }
  const discardConflictFiles = async (files: GitFile[]) => {
    const paths = files.map((file) => file.path)
    if (!paths.length) return
    const snapshots: string[] = []
    for (const path of paths) {
      const snapshot = await discardSnapshot(root, [path])
      if (!snapshot) return
      snapshots.push(snapshot)
    }
    const side = t(rebasing ? 'git.conflictTargetShort' : 'git.conflictCurrentShort')
    if (
      !(await useUi.getState().confirm({
        title: t('git.discardChanges'),
        message: `${t('git.discardConflictConfirm', { side, count: paths.length })}\n\n${paths.join('\n')}`,
        danger: true,
      }))
    )
      return
    await branchMutation(
      root,
      'resolve-conflict',
      async () => {
        for (const [i, path] of paths.entries())
          await api.gitResolveConflict(root, path, 'ours', undefined, snapshots[i])
      },
      true,
    )
  }
  // A filter or external Git update can move selected paths out of this list. Include
  // collapsed children, keep selection order and never act on another section's files.
  const menuPaths = useMemo(() => {
    if (!menu) return []
    const files = menu.staged ? staged : changes
    const path = menu.file.path
    if (!files.some((file) => file.path === path)) return []
    if (selection.staged !== menu.staged || !selectedPaths.has(path) || selectedPaths.size === 1)
      return [path]
    const current = new Set(files.map((file) => file.path))
    return selection.paths.filter((path) => current.has(path))
  }, [menu, staged, changes, selection, selectedPaths])
  useEffect(() => {
    if (menu && !menuPaths.length) setMenu(null)
  }, [menu, menuPaths])
  const conflictMenu = Boolean(menu && conflictPaths.has(menu.file.path))
  const editor = useEditorMenu(
    root,
    menuPaths.length === 1 ? menu?.file.path : undefined,
    menu?.staged ? 'staged' : 'working',
  )
  const actionPaths = useMemo(
    () => menuPaths.filter((path) => conflictPaths.has(path) === conflictMenu),
    [menuPaths, conflictPaths, conflictMenu],
  )
  const selectedAiScope = {
    kind: menu?.staged ? ('staged' as const) : ('changes' as const),
    paths: menuPaths,
  }
  const menuItems: MenuItem[] = menu
    ? [
        ...(aiEnabled
          ? [
              {
                label: aiT('AI 总结'),
                tone: 'ai' as const,
                icon: 'sparkle' as const,
                onClick: () => reviewAi(root, selectedAiScope, aiT('AI 总结')),
              },
              {
                label: aiT('AI 检查'),
                tone: 'ai' as const,
                icon: 'sparkle' as const,
                onClick: () => checkAi(root, selectedAiScope, aiT('AI 检查')),
              },
              {
                label: aiT('加入会话'),
                tone: 'ai' as const,
                icon: 'sparkle' as const,
                onClick: () => attachAi(root, selectedAiScope, selectedAiScope.paths.join(', ')),
              },
              ...(conflictMenu
                ? [
                    {
                      label: aiT('AI 处理'),
                      tone: 'ai' as const,
                      icon: 'sparkle' as const,
                      onClick: () => aiResolve(actionPaths),
                    },
                  ]
                : []),
              { type: 'separator' as const },
            ]
          : []),
        {
          label: t(menu.staged ? 'git.unstageSelected' : 'git.stageSelected'),
          disabled: locked,
          onClick: () => toggleFile(menu.file, menu.staged),
        },
        ...(conflictMenu
          ? [
              { type: 'separator' as const },
              {
                label: currentSideLabel,
                disabled: locked,
                onClick: () => void resolve(menu.file, 'ours'),
              },
              {
                label: incomingSideLabel,
                disabled: locked,
                onClick: () => void resolve(menu.file, 'theirs'),
              },
              {
                label: t('git.resolveBoth'),
                disabled: locked,
                onClick: () => void resolve(menu.file, 'both'),
              },
              {
                label: t('标记为已解决'),
                disabled: locked,
                onClick: () => void useGit.getState().markResolved(root, actionPaths),
              },
              {
                label: t('git.regenerateMarkers'),
                danger: true,
                disabled: locked,
                onClick: () => void useGit.getState().resetConflict(root, menu.file.path),
              },
              { type: 'separator' as const },
              {
                label: t('git.discardConflict', {
                  side: t(rebasing ? 'git.conflictTargetShort' : 'git.conflictCurrentShort'),
                }),
                danger: true,
                disabled: locked,
                onClick: () => {
                  const selected = new Set(actionPaths)
                  void discardConflictFiles(
                    (status?.conflicts ?? []).filter((file) => selected.has(file.path)),
                  )
                },
              },
              {
                label: t('git.removeFiles'),
                danger: true,
                disabled: locked,
                onClick: () => void useGit.getState().removeFiles(root, actionPaths),
              },
            ]
          : [
              {
                label: t('git.discardChanges'),
                danger: true,
                disabled: locked || pendingIndex || menu.staged,
                onClick: () => void useGit.getState().discardFiles(root, actionPaths),
              },
              {
                label: t('git.removeFiles'),
                danger: true,
                disabled: locked,
                onClick: () => void useGit.getState().removeFiles(root, actionPaths),
              },
              {
                label: t('git.ignoreFiles'),
                disabled: locked,
                onClick: () => void useGit.getState().ignoreFiles(root, actionPaths),
              },
            ]),
        { type: 'separator' },
        ...gitFileMenu(
          root,
          menu.file.path,
          null,
          menu.staged,
          exists,
          editor,
          menuPaths.length === 1
            ? {
                label: t('行历史'),
                disabled: isImagePath(menu.file.path),
                onClick: () => {
                  const target = snapshotOf(
                    menu.file,
                    menu.staged,
                    menu.file.status === 'D' ? 'old' : 'new',
                  )
                  if (target) void chooseHistoryLine(root, target, lineHistory.open)
                },
              }
            : undefined,
          stagedRenames.get(menu.file.originalPath || menu.file.path) ||
            menu.file.originalPath ||
            menu.file.path,
        ),
      ]
    : []
  const operation = status?.operation,
    bypassHooks = operation
      ? operationHooks?.kind === operation.kind
        ? operationHooks.skipHooks
        : true
      : amend || skipHooks,
    baseLabel = operation
      ? t(operationLabel[operation.kind])
      : t(amend ? 'git.amendCommit' : 'git.commit'),
    submitLabel =
      forcePush && shouldPushAfterCommit && !operation ? t('git.forceCommit') : baseLabel,
    stagedCount = status?.staged.length ?? 0,
    hiddenStaged = status?.conflicts.length ? 0 : stagedCount - staged.length,
    showPushMarker = shouldPushAfterCommit,
    emptyMessage = !message.trim()
  const setBypassHooks = (checked: boolean) => {
    if (operation) setOperationHooks({ kind: operation.kind, skipHooks: checked })
    else setSkipHooks(checked)
  }
  const firstPushReady =
    !shouldPushAfterCommit || !untrackedBranch || Boolean(plannedRemote && !invalidFirstPush)
  const canCommit = Boolean(
    status &&
    !locked &&
    !pendingIndex &&
    !status.conflicts.length &&
    (!sign || signing?.ready) &&
    (operation ? !emptyMessage : true) &&
    (operation || amend || status.staged.length) &&
    (operation || firstPushReady),
  )
  const setPushChoice = (checked: boolean, remember: boolean) => {
    setPush(checked)
    if (remember) rememberView({ pushAfterCommit: checked })
    if (untrackedBranch && currentBranchName) {
      if (checked) prepareFirstPushPlan(currentBranchName)
      else {
        cancelFirstPushRead()
        setFirstPushPlan(null)
      }
    }
    if (!checked) setForcePush(false)
  }
  const pushNewBranch = async (branch: string) => {
    const reviewPush = () => {
      setFirstPushPlan((current) => (current === activeFirstPushPlan ? undefined : current))
      if (useWorkspace.getState().activeRootId === root)
        window.dispatchEvent(new CustomEvent('gitgt:git-action', { detail: 'push' }))
    }
    // A rebase may restore a previously hidden branch with no confirmed target.
    if (activeFirstPushPlan?.branch !== branch || !plannedRemote?.push || invalidFirstPush)
      return reviewPush()
    const current = useGit
      .getState()
      .branches[root]?.branches.find((ref) => ref.kind === 'local' && ref.current)
    if (current?.name !== branch || current.upstream) return reviewPush()
    const request = { id: `commit-first-push:${crypto.randomUUID()}`, preview: false }
    firstPushPlanRequest.current = request
    let snapshot
    try {
      snapshot = await api.gitRepositoryRefs(root, request.id, true)
      if (firstPushPlanRequest.current !== request) return
    } catch (error) {
      const code = errorCode(error)
      if (firstPushPlanRequest.current !== request || code === 'git.readCancelled') return
      if (code === 'git.remoteChanged' || code === 'git.invalidRemote' || code === 'git.noRemote')
        return reviewPush()
      reportGitError(error, root, t('git.push'))
      return
    } finally {
      if (firstPushPlanRequest.current === request) firstPushPlanRequest.current = null
    }
    if (snapshot.current !== branch) {
      reportGitError({ code: 'git.graphChanged' }, root, t('git.push'))
      return
    }
    // Only the local commit should advance. Never adopt another destination or a newer force lease.
    const remote = snapshot.remotes.find((item) => item.name === plannedRemote.name)
    const remoteRef = snapshot.refs.find(
      (ref) => ref.kind === 'remote' && ref.name === firstPushTarget,
    )
    if (
      !remote ||
      invalidPushTarget(remote) ||
      expectedFetchUrl(remote) !== expectedFetchUrl(plannedRemote) ||
      remote.push?.snapshot !== plannedRemote.push.snapshot ||
      remoteRef?.sha !== firstPushTargetRef?.sha
    )
      return reviewPush()
    const local = snapshot.refs.find((ref) => ref.kind === 'local' && ref.name === branch)
    if (!local) {
      reportGitError({ code: 'git.graphChanged' }, root, t('git.push'))
      return
    }
    if (local.upstream) return reviewPush()
    await pushSelection(
      root,
      {
        requireNoUpstream: true,
        remote: remote.name,
        expectedUrl: expectedFetchUrl(plannedRemote),
        expectedPush: plannedRemote.push.snapshot,
        branches: [
          {
            local: branch,
            remote: branch,
            sha: local.sha,
            remoteSha: firstPushTargetRef?.sha ?? null,
            track: true,
          },
        ],
        tags: false,
        tagSnapshot: snapshot.tagSnapshot,
        force: forcePush,
      },
      undefined,
      reviewPush,
    )
  }
  const submit = async () => {
    if (!canCommit) return
    if (
      !operation &&
      emptyMessage &&
      !(await useUi.getState().confirm({
        title: t('git.emptyCommitTitle'),
        message: t('git.emptyCommitConfirm'),
        confirmText: t('git.commit'),
      }))
    )
      return
    if (
      ((!operation && amend) || (forcePush && shouldPushAfterCommit)) &&
      !(await useUi.getState().confirm({
        title: forcePush && shouldPushAfterCommit ? t('git.forceCommit') : t('git.amendOption'),
        message:
          forcePush && shouldPushAfterCommit ? t('git.forceCommitConfirm') : t('git.amendConfirm'),
        danger: true,
      }))
    )
      return
    const git = useGit.getState()
    const finish = async () => {
      // A successful continue can stop at an edit or another step; only finish/push after Git ends it.
      const refreshed = useGit.getState().statuses[root]
      if (
        operation &&
        (!refreshed || refreshed.error || refreshed.operation || refreshed.conflicts.length)
      )
        return
      saveGitFilesNavigation(root, {
        ...navigation.current,
        message: '',
        amend: false,
        skipHooks: false,
        signOff: false,
        sign: false,
      })
      setMessage('')
      setAmend(false)
      setSkipHooks(false)
      setSignOff(false)
      setSign(false)
      if (shouldPushAfterCommit) {
        const completedBranch =
          operation && !untrackedBranch
            ? useGit
                .getState()
                .branches[root]?.branches.find(
                  (branch) => branch.current && branch.kind === 'local',
                )
            : currentBranch
        if (completedBranch && !completedBranch.upstream) await pushNewBranch(completedBranch.name)
        else if (forcePush) await git.forcePush(root)
        else await git.push(root)
      }
      setForcePush(false)
    }
    const success = operation
      ? await git.continueOperation(root, message, { bypassHooks, sign, signOff })
      : await git.commit(
          root,
          message,
          {
            amend,
            skipHooks: skipHooks || amend,
            signOff,
            sign,
            allowEmptyMessage: emptyMessage,
          },
          finish,
        )
    if (success) await finish()
  }
  const linesChange = useCallback((next: GitLineSelection[]) => setLines(next), []),
    closeHistory = useCallback((restore = false) => {
      setHistory(null)
      if (restore) textarea.current?.focus()
    }, [])
  const emptyFiles = Boolean(
    status &&
    status.isRepo &&
    !status.error &&
    !operation &&
    !status.staged.length &&
    !status.changes.length &&
    !status.untracked.length &&
    !status.conflicts.length,
  )
  const compareText = editorEnabled && (
    <button
      type="button"
      className="flex shrink-0 items-center justify-center rounded p-1 text-accent hover:bg-hover"
      aria-label={t('手动文本对比')}
      data-tip={t('手动文本对比')}
      onClick={() => setManualDiff(true)}
    >
      <Icon name="split-right" size={15} />
    </button>
  )
  const editProjectFile = editorEnabled && (
    <button
      type="button"
      className={
        emptyFiles
          ? 'flex items-center gap-1'
          : 'flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-accent hover:bg-hover'
      }
      onClick={() => editWorktreeFile(root)}
    >
      <Icon name="edit" size={14} />
      {t('编辑项目文件')}
    </button>
  )
  return (
    <div
      className="absolute inset-0 flex min-h-0 flex-col bg-bg"
      ref={container}
      data-git-no-suspend={preventSuspend || manualDiff ? 'true' : undefined}
    >
      {emptyFiles ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-bg p-6">
          <div className="flex max-w-full flex-col items-center gap-4 text-center">
            <Icon name="git" size={36} className="text-muted/40" />
            <p className="text-md text-muted">{t('git.nothingToCommit')}</p>
            <div className="flex flex-wrap justify-center gap-4 text-sm text-accent">
              {compareText}
              {editProjectFile}
              <button
                onClick={() =>
                  void api.projectOpenDirectory(root).catch((error) => reportGitError(error, root))
                }
              >
                {t('git.openFolder')}
              </button>
              <button
                onClick={() =>
                  void api.gitOpenTerminal(root).catch((error) => reportGitError(error, root))
                }
              >
                {t('git.openTerminal')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-soft bg-panel px-3">
            <span className="shrink-0 whitespace-nowrap text-xs text-muted">
              {t('git.fileStatus')}
            </span>
            <input
              className={`${compactInput} ml-auto min-w-0 flex-1`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('git.filterFiles')}
              aria-label={t('git.filterFiles')}
            />
            {compareText}
            {editProjectFile}
          </div>
          <div className="flex min-h-0 flex-1">
            <div
              className="git-file-sections flex min-h-0 min-w-[240px] flex-col border-r border-line-soft"
              ref={filesPanel}
              style={{ width: `${width * 100}%` }}
            >
              <section
                data-staged
                className="flex min-h-[60px] flex-col"
                style={{ height: `${upper * 100}%` }}
              >
                <div className="git-file-section-header flex h-9 shrink-0 items-center gap-2 border-b border-line-soft px-3">
                  <Checkbox
                    checked
                    label={t('git.unstageAll')}
                    disabled={locked || !staged.length}
                    onChange={() => toggle(staged, true)}
                  />
                  <span
                    className="min-w-0 truncate text-xs font-semibold"
                    title={t('git.section.staged')}
                  >
                    {t('git.section.staged')}
                  </span>
                  <GitFileViewPicker
                    section={t('git.section.staged')}
                    value={stagedMode}
                    onPick={(value) => {
                      setStagedMode(value)
                      rememberView({ stagedMode: value })
                    }}
                  />
                  <span className="text-xs text-muted">{staged.length}</span>
                  {aiEnabled && (
                    <button
                      className="ai-accent ai-icon-control"
                      aria-label={aiT('提交前风险检查')}
                      data-tip={aiT('提交前风险检查')}
                      disabled={!status?.staged.length || stagedAiRunning}
                      aria-busy={stagedAiRunning}
                      onClick={() =>
                        reviewAi(root, { kind: 'staged' }, aiT('提交前风险检查'), 'risk')
                      }
                    >
                      <span
                        className={`ai-glyph ${stagedAiRunning ? 'ai-busy' : ''}`}
                        style={{ width: 14, height: 14 }}
                        aria-hidden="true"
                      />
                      {stagedAiRunning && (
                        <span className="ai-inline-loading">({aiT('生成中')})</span>
                      )}
                    </button>
                  )}
                  <div className="ml-auto flex min-w-16 items-center gap-1">
                    <button
                      className="min-w-0 truncate text-xs text-fg-emphasis hover:text-accent disabled:text-muted"
                      title={t('git.unstageAll')}
                      disabled={locked || !staged.length}
                      onClick={() => toggle(staged, true)}
                    >
                      {t('git.unstageAll')}
                    </button>
                    <GitFileBatchMenu
                      root={root}
                      files={staged}
                      staged
                      disabled={locked || pendingIndex}
                    />
                  </div>
                </div>
                <GitStatusFiles
                  root={root}
                  pendingIndex={pendingIndex}
                  files={staged}
                  reveal={chosen?.staged ? revealPath : undefined}
                  initialScrollTop={saved?.stagedScroll}
                  onScrollPosition={(top) => {
                    scrollPosition.current.staged = top
                  }}
                  mode={stagedMode}
                  selected={selection.staged ? selectedPaths : new Set()}
                  conflicts={conflictPaths}
                  readyConflicts={readyConflicts}
                  staged
                  disabled={locked}
                  onSelect={(file, event, visible) => select(file, true, event, visible)}
                  onSelectAll={(files) => selectFiles(files, true)}
                  onToggle={(file) => toggleFile(file, true)}
                  onMenu={(file, x, y, anchor) => openMenu(file, true, x, y, anchor)}
                  onTransfer={(batch) => toggle(batch, true)}
                />
              </section>
              <Splitter
                direction="h"
                tone="editor"
                onDrag={(delta) =>
                  setUpper((value) =>
                    Math.min(
                      0.8,
                      Math.max(0.2, value + delta / (filesPanel.current?.clientHeight || 1)),
                    ),
                  )
                }
              />
              <section data-unstaged className="flex min-h-0 flex-1 flex-col">
                <div className="git-file-section-header flex h-9 shrink-0 items-center gap-2 border-b border-line-soft px-3">
                  <Checkbox
                    checked={false}
                    label={t('git.stageAll')}
                    disabled={locked || !changes.length}
                    onChange={() => toggle(changes, false)}
                  />
                  <span
                    className="min-w-0 truncate text-xs font-semibold"
                    title={t('git.section.changes')}
                  >
                    {t('git.section.changes')}
                  </span>
                  <GitFileViewPicker
                    section={t('git.section.changes')}
                    value={changesMode}
                    onPick={(value) => {
                      setChangesMode(value)
                      rememberView({ changesMode: value })
                    }}
                  />
                  <span className="text-xs text-muted">{changes.length}</span>
                  {aiEnabled && (
                    <button
                      className="ai-accent ai-icon-control"
                      aria-label={aiT('AI 总结')}
                      data-tip={aiT('AI 总结')}
                      disabled={!changes.length || changesAiRunning}
                      aria-busy={changesAiRunning}
                      onClick={() => reviewAi(root, { kind: 'changes' }, aiT('AI 总结'))}
                    >
                      <span
                        className={`ai-glyph ${changesAiRunning ? 'ai-busy' : ''}`}
                        style={{ width: 14, height: 14 }}
                        aria-hidden="true"
                      />
                      {changesAiRunning && (
                        <span className="ai-inline-loading">({aiT('生成中')})</span>
                      )}
                    </button>
                  )}
                  <div className="ml-auto flex min-w-16 items-center gap-1">
                    {aiEnabled && Boolean(status?.conflicts.length) && (
                      <button
                        className="ai-accent ai-icon-control"
                        aria-label={aiT('AI 处理全部冲突')}
                        data-tip={aiT('AI 处理全部冲突')}
                        disabled={locked}
                        aria-busy={conflictAiRunning}
                        onClick={() => aiResolve(status?.conflicts.map((file) => file.path) ?? [])}
                      >
                        <span
                          className="ai-glyph"
                          style={{ width: 14, height: 14 }}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    <button
                      className="min-w-0 truncate text-xs text-fg-emphasis hover:text-accent disabled:text-muted"
                      title={t('git.stageAll')}
                      disabled={locked || !changes.length}
                      onClick={() => toggle(changes, false)}
                    >
                      {t('git.stageAll')}
                    </button>
                    <GitFileBatchMenu
                      root={root}
                      files={changes}
                      staged={false}
                      disabled={locked || pendingIndex}
                    />
                  </div>
                </div>
                <GitStatusFiles
                  root={root}
                  pendingIndex={pendingIndex}
                  files={changes}
                  reveal={chosen?.staged ? undefined : revealPath}
                  initialScrollTop={saved?.changesScroll}
                  onScrollPosition={(top) => {
                    scrollPosition.current.changes = top
                  }}
                  mode={changesMode}
                  selected={!selection.staged ? selectedPaths : new Set()}
                  conflicts={conflictPaths}
                  readyConflicts={readyConflicts}
                  staged={false}
                  disabled={locked}
                  onSelect={(file, event, visible) => select(file, false, event, visible)}
                  onSelectAll={(files) => selectFiles(files, false)}
                  onToggle={(file) => toggleFile(file, false)}
                  onMenu={(file, x, y, anchor) => openMenu(file, false, x, y, anchor)}
                  onTransfer={(batch) => toggle(batch, false)}
                />
              </section>
            </div>
            <Splitter
              direction="v"
              tone="editor"
              onDrag={(delta) =>
                setWidth((value) =>
                  Math.min(
                    0.7,
                    Math.max(0.25, value + delta / (container.current?.clientWidth || 1)),
                  ),
                )
              }
            />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-soft bg-panel px-3">
                <GitPreviewHeading
                  file={
                    chosen && conflictPaths.has(chosen.file.path)
                      ? { ...chosen.file, status: 'U' }
                      : chosen?.file
                  }
                  fallback={t('diff.view')}
                  format={
                    showEncoding && chosen && !image && loadedPreview === previewKey
                      ? format
                      : undefined
                  }
                  syntax={syntax.control}
                />
                {whitespace.control}
                {!image ? (
                  <GitDiffPicker
                    direction={diffLayout.direction}
                    conflict={!!selectedConflict}
                    value={activeView}
                    onPick={(value: DiffView | 'conflict') => {
                      if (selectedConflict) {
                        if (chosen?.entry)
                          setRequested({ path: chosen.file.path, staged: chosen.staged })
                        setConflictView({
                          path: selectedConflict.path,
                          mode: value,
                        })
                      } else if (value !== 'conflict') setView(value)
                    }}
                  />
                ) : null}
              </div>
              {chosen && selectedConflict ? (
                <div className="flex shrink-0 flex-col gap-2 border-b border-line-soft px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-conflict">
                    <Icon name="warning" size={15} className="shrink-0" />
                    <span role="status">
                      {remaining
                        ? t('剩余 {count} 个冲突块', { count: remaining })
                        : t(
                            conflictPreview.ready
                              ? '冲突内容已处理，待标记已解决'
                              : 'git.pendingConflict',
                          )}
                    </span>
                    {blockView &&
                      !crossFile &&
                      remaining === 1 &&
                      conflictJump(1, t('定位未解决的冲突'), 'locate')}
                    {blockView && (crossFile || remaining > 1) && (
                      <div className="flex shrink-0 items-center gap-1">
                        {conflictJump(-1, t('上一个未解决的冲突'), 'arrow-up')}
                        {conflictJump(1, t('下一个未解决的冲突'), 'arrow-down')}
                      </div>
                    )}
                    {!image && (
                      <label
                        className="ml-auto flex cursor-pointer items-center gap-2 text-fg"
                        data-tip="Base · Ours · Theirs"
                      >
                        {t('三方对比')}
                        <Toggle
                          role="switch"
                          ariaLabel={t('三方对比')}
                          value={threeWay}
                          onChange={(value) => setCompareRoot(value ? root : undefined)}
                        />
                      </label>
                    )}
                  </div>
                  <div className="conflict-actions" role="group" aria-label={t('git.conflictView')}>
                    {aiEnabled && (
                      <button
                        className={`${settingsButton} ai-accent ai-icon-control`}
                        aria-label={aiT('AI 处理')}
                        data-tip={aiT('AI 处理')}
                        disabled={locked || conflictPreview.refreshing}
                        aria-busy={conflictAiRunning}
                        onClick={() => aiResolve([chosen.file.path])}
                      >
                        <span
                          className="ai-glyph"
                          style={{ width: 16, height: 16 }}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    {conflictAiRunning && (
                      <span className="ai-inline-loading">({aiT('生成中')})</span>
                    )}
                    {(
                      [
                        ['ours', currentSideLabel],
                        ['theirs', incomingSideLabel],
                        ['both', t('git.resolveBoth')],
                      ] as const
                    ).map(([strategy, label]) => (
                      <button
                        key={strategy}
                        className={settingsButton}
                        disabled={locked || conflictPreview.refreshing}
                        onClick={() => void resolve(chosen.file, strategy)}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      className={`${settingsButton} ml-auto text-danger`}
                      disabled={locked || Boolean(conflictPreview.data?.blocks.length)}
                      onClick={() => void useGit.getState().markResolved(root, [chosen.file.path])}
                    >
                      {t('git.markResolved')}
                    </button>
                  </div>
                </div>
              ) : null}
              {selectedConflict && !image && threeWay && (
                <Suspense
                  fallback={<span className="p-2 text-xs text-muted">{t('diff.loading')}</span>}
                >
                  <GitConflictStages
                    key={JSON.stringify([root, selectedConflict.path, epoch])}
                    root={root}
                    file={selectedConflict}
                    currentTitle={t(rebasing ? 'git.resolveRebaseTarget' : 'git.conflictCurrent')}
                    incomingTitle={t(rebasing ? 'git.resolveRebaseCommit' : 'git.conflictIncoming')}
                  />
                </Suspense>
              )}
              {chosen && loadedPreview !== previewKey ? (
                <div className="p-4 text-xs text-muted">{t('diff.loading')}</div>
              ) : !chosen ? (
                <div className="p-4 text-xs text-muted">
                  {t(term ? 'git.noMatchingFiles' : 'git.selectFile')}
                </div>
              ) : image ? (
                <Suspense fallback={<span>{t('diff.loading')}</span>}>
                  <GitImagePreview
                    root={root}
                    rel={chosen.file.path}
                    staged={chosen.staged}
                    epoch={epoch}
                  />
                </Suspense>
              ) : blockView ? (
                <Suspense fallback={<span>{t('diff.loading')}</span>}>
                  <GitConflictPreview
                    navigate={navigateConflict}
                    initialDirection={chosen.entry}
                    onBoundary={crossFile ? moveConflictFile : undefined}
                    onAiResolve={aiEnabled ? (id) => aiResolve([chosen.file.path], id) : undefined}
                    aiLabel={aiT('AI 处理')}
                    aiRunning={conflictAiRunning}
                    key={`${root}:${chosen.file.path}`}
                    data={conflictPreview.data}
                    refreshing={conflictPreview.refreshing}
                    patch={patch}
                    focused={activeView === 'conflict'}
                    initialScrollTop={scrollPosition.current.diff}
                    onScrollPosition={(top) => {
                      scrollPosition.current.diff = top
                    }}
                    locked={locked}
                    currentTitle={t(rebasing ? 'git.resolveRebaseTarget' : 'git.conflictCurrent')}
                    incomingTitle={t(rebasing ? 'git.resolveRebaseCommit' : 'git.conflictIncoming')}
                    currentLabel={currentSideLabel}
                    incomingLabel={incomingSideLabel}
                    onResolve={(strategy, region) => resolve(chosen.file, strategy, region)}
                  />
                </Suspense>
              ) : activeView === 'blame' ? (
                <GitBlameView
                  highlight={!!syntax.path}
                  root={root}
                  rel={blameSnapshot?.rel ?? chosen.file.path}
                  sha={blameSnapshot?.sha || null}
                  staged={blameSnapshot?.kind === 'index'}
                  changedSide={chosenSide}
                  {...historyActions}
                  aiExplain={aiPreview}
                  patch={skipped ? '' : patch}
                  epoch={epoch}
                />
              ) : previewError ? (
                <div role="status" className="p-4 text-xs text-danger">
                  {previewError}
                </div>
              ) : (
                <GitPatchPreview
                  patch={patch}
                  onShowWhitespace={whitespace.showAll}
                  locateLine={aiLine?.path === chosen.file.path ? aiLine.line : undefined}
                  onLocated={() => setAiLine(null)}
                  aiExplain={aiPreview}
                  {...historyActions}
                  initialScrollTop={scrollPosition.current.diff}
                  onScrollPosition={(top) => {
                    scrollPosition.current.diff = top
                  }}
                  skipped={skipped}
                  highlightPath={syntax.path}
                  {...diffLayout.patch}
                  onSelection={conflictPaths.has(chosen.file.path) ? undefined : linesChange}
                  hunkActions={
                    conflictPaths.has(chosen.file.path)
                      ? undefined
                      : {
                          staged: chosen.staged,
                          disabled: locked || loading,
                          apply: (action, selectedLines) =>
                            void useGit
                              .getState()
                              .applyLines(
                                root,
                                chosen.file.path,
                                chosen.staged,
                                action,
                                patch,
                                selectedLines,
                              ),
                        }
                  }
                />
              )}
            </div>
          </div>
        </>
      )}
      <form
        className="shrink-0 border-t border-line-soft bg-panel px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className="mb-2 flex items-center gap-2">
          <button
            type="button"
            className="flex h-7 min-w-0 items-center gap-2 text-xs font-semibold hover:text-accent"
            onClick={() => setDialog({ kind: 'identity', root })}
          >
            <Icon name="user" size={14} />
            {identity?.name && identity.email
              ? `${identity.name} <${identity.email}>`
              : t('git.identityUnset')}
            <Icon name="chevron-down" size={10} />
          </button>
          {aiEnabled && (
            <button
              type="button"
              className="ml-auto flex h-7 w-7 items-center justify-center rounded ai-accent hover:bg-hover"
              aria-label={aiT('生成提交说明')}
              data-tip={aiT('生成提交说明')}
              disabled={
                locked ||
                Boolean(message) ||
                suggestionLoading ||
                (!staged.length && !changes.length)
              }
              aria-busy={suggestionLoading}
              onClick={regenerate}
            >
              <span
                className={`ai-glyph ${suggestionLoading ? 'ai-busy' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
          <button
            type="button"
            className={`${aiEnabled ? '' : 'ml-auto'} flex h-7 items-center gap-1 rounded px-2 text-xs text-muted hover:bg-hover`}
            aria-label={t('git.commitHistory')}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              setHistory({ x: rect.right, y: rect.bottom + 4, anchor: event.currentTarget })
            }}
          >
            <Icon name="clock" size={14} />
            {t('git.commitHistory')}
          </button>
          <button
            type="button"
            className="flex h-7 items-center gap-1 rounded px-2 text-xs text-muted hover:bg-hover"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              setOptions({ x: rect.right, y: rect.bottom + 4, anchor: event.currentTarget })
            }}
          >
            {t('git.commitOptions')}
            <Icon name="chevron-down" size={10} />
          </button>
        </div>
        <div className="relative">
          <textarea
            data-verbatim
            ref={textarea}
            className={`${settingsInput} h-[74px] resize-none py-2 font-mono text-xs`}
            value={message}
            onChange={(event) => {
              operationMessage.current = ''
              setMessage(event.target.value)
            }}
            aria-label={t('git.commitPlaceholder')}
            placeholder={
              aiEnabled && !message && (suggestion || suggestionLoading)
                ? ''
                : t('git.commitPlaceholder')
            }
            onKeyDown={(event) => {
              if (isCompositionKey(event.nativeEvent)) return
              if (event.key === 'Tab' && !event.shiftKey && !message && suggestion) {
                event.preventDefault()
                setMessage(suggestion)
                void recordAiBehavior(root, 'commitDraftAccepted', suggestion)
              }
            }}
            onDoubleClick={() => {
              if (!message && suggestion) {
                setMessage(suggestion)
                void recordAiBehavior(root, 'commitDraftAccepted', suggestion)
              }
            }}
            disabled={locked}
          />
          {aiEnabled && !message && (suggestion || suggestionLoading) && (
            <div className="ai-commit-placeholder font-mono text-xs" aria-hidden="true">
              {suggestion || t('git.commitPlaceholder')}{' '}
              <em>({suggestionLoading ? aiT('生成中') : aiT('Tab 或双击接受')})</em>
            </div>
          )}
        </div>
        {shouldPushAfterCommit && invalidFirstPush ? (
          <p className="mt-2 text-xs text-danger">{t('error.git.invalidRemote')}</p>
        ) : (
          shouldPushAfterCommit &&
          plannedUrls &&
          plannedUrls.length > 1 && (
            <div className="mt-2 text-xs">
              <div className="font-medium text-warning">
                {t('推送到全部地址', { count: plannedUrls.length })}
              </div>
              <VirtualList count={plannedUrls.length} rowHeight={20} maxHeight={48}>
                {(index) => (
                  <div
                    className="cursor-text truncate select-text text-muted"
                    title={plannedUrls[index]}
                  >
                    {plannedUrls[index]}
                  </div>
                )}
              </VirtualList>
            </div>
          )
        )}
        <div className="mt-2 flex items-center gap-4">
          <div className="flex min-w-0 max-w-[58%] items-center gap-2">
            <label
              className={`flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs ${forcePush ? 'text-danger' : ''}`}
            >
              <Checkbox
                checked={forcePush ? true : pushChecked}
                label={pushControlLabel}
                disabled={locked}
                onChange={(checked) => setPushChoice(checked, true)}
              />
              <span className="min-w-0 truncate" title={pushControlTitle}>
                {firstPushTarget && shouldPushAfterCommit ? (
                  <>
                    {pushTemplate[0]}
                    {firstPushTargetRef ? (
                      <strong
                        className={`font-semibold ${forcePush ? 'text-danger' : 'text-accent'}`}
                      >
                        {firstPushTarget}
                      </strong>
                    ) : (
                      <>
                        <span className="font-normal text-accent">
                          {newRemoteBranchTemplate[0]}
                          {firstPushTarget}
                        </span>
                        <span className="font-normal text-warning">
                          {newRemoteBranchTemplate.slice(1).join('{branch}')}
                        </span>
                      </>
                    )}
                    {pushTemplate.slice(1).join('{branch}')}
                  </>
                ) : upstream ? (
                  <>
                    {pushTemplate[0]}
                    <strong
                      className={`font-semibold ${forcePush ? 'text-danger' : 'text-accent'}`}
                    >
                      {upstream}
                    </strong>
                    {pushTemplate.slice(1).join('{branch}')}
                  </>
                ) : (
                  pushLabel
                )}
              </span>
              {forcePush ? `（${t('git.forceCommit')}）` : ''}
            </label>
            {untrackedBranch && shouldPushAfterCommit && (!firstPushTarget || invalidFirstPush) ? (
              activeFirstPushPlan?.loading ? (
                <span className="shrink-0 text-2xs text-muted">{t('diff.loading')}</span>
              ) : activeFirstPushPlan && activeFirstPushPlan.remotes.length > 1 ? (
                <Picker
                  label={t('git.repo.firstPushRemote')}
                  value={activeFirstPushPlan.remote}
                  options={activeFirstPushPlan.remotes.map((item) => ({
                    id: item.name,
                    label: item.name,
                  }))}
                  onPick={(remote) =>
                    setFirstPushPlan((current) =>
                      current?.branch === currentBranchName ? { ...current, remote } : current,
                    )
                  }
                  className="h-6 w-[132px] shrink-0"
                />
              ) : activeFirstPushPlan && !invalidFirstPush ? (
                <span
                  className="shrink-0 truncate text-2xs text-danger"
                  title={t('error.git.noRemote')}
                >
                  {t('error.git.noRemote')}
                </span>
              ) : null
            ) : null}
          </div>
          <label className="flex h-8 min-w-0 cursor-pointer items-center gap-2 text-xs">
            <Checkbox
              checked={amend}
              label={t('git.amendOption')}
              disabled={locked || Boolean(operation)}
              onChange={setAmend}
            />
            <span className="truncate" title={t('git.amendOption')}>
              {t('git.amendOption')}
            </span>
          </label>
          <label
            className={`flex h-8 min-w-0 items-center gap-2 text-xs ${locked || (!operation && amend) ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <Checkbox
              checked={bypassHooks}
              label={t('git.skipHooksOption')}
              disabled={locked || (!operation && amend)}
              onChange={setBypassHooks}
            />
            <span className="truncate" title={t('git.skipHooksOption')}>
              {t('git.skipHooksOption')}
            </span>
          </label>
          {operation ? (
            <>
              <button
                type="button"
                className={`${settingsButton} text-danger`}
                disabled={locked}
                onClick={() => void useGit.getState().abortOperation(root)}
              >
                {t('common.abort')}
              </button>
              {operation.canSkip ? (
                <button
                  type="button"
                  className={settingsButton}
                  disabled={locked}
                  onClick={() => void useGit.getState().skipOperation(root)}
                >
                  {t('common.skip')}
                </button>
              ) : null}
            </>
          ) : null}
          <button
            type="submit"
            className={`ml-auto flex min-h-8 items-center justify-center gap-1 rounded px-5 text-xs font-semibold text-accent-fg disabled:cursor-not-allowed disabled:opacity-40 ${forcePush && push ? 'git-button-danger' : 'git-button-primary'} ${amend && !operation ? 'git-button-amend' : ''} ${(skipHooks || amend) && !operation ? 'git-button-bypass' : ''}`}
            disabled={!canCommit}
            title={
              status?.conflicts.length
                ? t('git.commitBlockedConflicts')
                : hiddenStaged > 0
                  ? t('git.filteredCommitScope', { count: stagedCount, hidden: hiddenStaged })
                  : undefined
            }
          >
            {hiddenStaged > 0 ? `${submitLabel} (${stagedCount})` : submitLabel}
            {showPushMarker ? (
              <span className="git-commit-push-marker font-bold" data-git-commit-push-marker>
                ({t('git.push')})
              </span>
            ) : null}
          </button>
        </div>
      </form>
      {lineHistory.dialog}
      {menu && menuPaths.length > 0 ? (
        <ContextMenu
          {...menu}
          align={menu.anchor ? 'end' : 'start'}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {options ? (
        <ContextMenu
          {...options}
          align="end"
          items={[
            {
              label: t('git.amendOption'),
              checked: amend,
              disabled: locked || Boolean(operation),
              onClick: () => setAmend((value) => !value),
            },
            {
              label: t('git.skipHooksOption'),
              checked: bypassHooks,
              disabled: locked || (!operation && amend),
              onClick: () => setBypassHooks(!bypassHooks),
            },
            {
              label: t('git.signCommit'),
              description: signing?.ready
                ? t('git.signing.configured')
                : signingError || t('git.signing.notConfigured'),
              checked: sign,
              disabled: locked || !signing?.ready,
              onClick: () => setSign((value) => !value),
            },
            {
              label: t('git.signOffOption'),
              checked: signOff,
              disabled: locked,
              onClick: () => setSignOff((value) => !value),
            },
            {
              label: t('git.forceCommitOption'),
              danger: true,
              checked: forcePush,
              disabled: locked,
              onClick: () => {
                setForcePush((value) => !value)
                setPushChoice(true, false)
              },
            },
          ]}
          onClose={() => setOptions(null)}
        />
      ) : null}
      {history ? (
        <GitCommitHistory
          root={root}
          {...history}
          onPick={(value) => {
            operationMessage.current = ''
            setMessage(value)
            closeHistory(true)
          }}
          onClose={closeHistory}
        />
      ) : null}
      {manualDiff && (
        <Suspense fallback={null}>
          <ManualDiffDialog onClose={() => setManualDiff(false)} />
        </Suspense>
      )}
      {dialog ? <GitDialogs dialog={dialog} onClose={() => setDialog(null)} /> : null}
    </div>
  )
}
