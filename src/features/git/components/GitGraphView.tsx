import { useOpenRemote } from './useOpenRemote'
import { useGitComparison } from './useGitComparison'
import { isCompositionKey } from '../../../shared/keyboard'
import { createLayoutObserver } from '../../../shared/layout-observer'
import { gitActionEnabled } from '../lib/gitActionAvailability'
import { normalizeRecentSearches } from '../../../shared/saved-searches'
import { useGitCodeSearch } from '../lib/gitCodeSearch'
import { formatTime } from '../../../shared/date-format'
import { absoluteTime } from '../lib/format'
import { useRepositoryView } from '../lib/repositoryView'
import type { RemoteChange } from '../lib/remoteBranches'
import { GitRefBadges } from './GitRefBadges'
import { useCommitArchive } from './useCommitArchive'
import {
  Component,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { reportFailure } from '../../../shell-errors'
import {
  api,
  errorCode,
  errorText,
  type GitGraphCommit,
  type GitGraphDetail,
  type GitGraphPage,
  type GitGraphRef,
  type GitFile,
} from '../lib/ipc'
import { useT, currentLocale, t as translateGit } from '../i18n'
import { useGit } from '../store/git'
import { useTabs } from '../store/tabs'
import { useUi } from '../store/ui'
import { notify } from '../../../shared/notice'
import { useWorkspace } from '../store/workspace'
import {
  gitGraphNavigation as navigation,
  gitGraphJumpTargets,
  gitGraphFollowTargets,
  gitGraphJumpRefs,
  updateGitGraphRemote,
  gitJumpReferenceAllowed,
  gitJumpFilterCandidates,
  type GitJumpRef,
  jumpToGitCommit,
  trimGitGraphPages,
  workingTreeFiles,
  precedingGraphPage,
  prioritizeGitRefs,
  resizeGitGraphColumn,
  gitGraphColumnBounds,
  gitGraphPaneSize,
  gitGraphPaneBounds,
  retainGitGraph,
  takeGitGraph,
  clearGitGraphHandoffs,
  type GitGraphNavigation as ViewState,
} from '../lib/gitGraphState'
import { budget, lightMemory } from '../lib/memoryBudget'
import {
  graphRowPathsByRow,
  graphVisiblePaths,
  graphLaneX,
  graphNodeCenterY,
  graphColumnWidthForLanes,
  graphHasWorkingRouteForHead,
  layoutGitGraphWithState,
  shouldConnectWorkingTreeRoute,
  shouldReserveWorkingTreeLane,
  type GraphLaneSlots,
  type GraphLayoutRow,
} from '../lib/gitGraphLayout'
import { applyGitLanePalette, gitLaneColor, gitLaneKeys } from '../lib/gitGraphColors'
import { copyText as copyGitText } from '../lib/clipboard'
import { logGitError, reportGitError } from '../lib/gitErrors'
import { Icon } from './Icon'
import { GitGraphFiles } from './GitGraphFiles'
import { useSettings } from '../store/settings'
import {
  useAiAvailable,
  aiLabel,
  attachAi,
  explainAiExcerpt,
  reviewAi,
  checkAi,
} from '../../ai/entry'
import { GitRepositoryDialog } from './GitRepositoryDialog'
import { GitTagsDialog } from './GitTagsDialog'
import { GitDialogs, type GitDialog } from './GitDialogs'
import { GitCommitHistory } from './GitCommitHistory'
import { GitCommitAttribution, gitAuthorClass } from './GitCommitAttribution'
import { GitSettings } from './GitSettings'
import { isImagePath } from '../lib/gitImages'
const GitImagePreview = lazy(() => import('./GitImagePreview'))
import { GitAvatar } from './GitAvatar'
import { gitCommitDay } from '../lib/gitGraphFiles'
import { Splitter } from './Splitter'
import { selectListedRows } from '../lib/gitLineSelection'
import type { AiScope } from '../../ai/api'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { GitPatchPreview } from './GitPatchPreview'
import { useGitWhitespace } from './useGitWhitespace'
import { GitFilePreviewTitle } from './GitFilePreviewTitle'
import { GitBlameView } from './GitBlameView'
import { GitHistoryDialogs, type GitHistoryDialog } from './GitHistoryDialogs'
import { RefVisibilityCheckbox } from './RefVisibilityCheckbox'
import type { RefVisibility } from '../../../shared/repository-views'
import { Picker } from './Picker'
import { compactFilterPicker, compactInput } from './SettingsControls'
import { onMemoryReclaim } from '../lib/memory'

function showUnlockHint() {
  notify(translateGit('git.graph.unlockHint'), 'info', { mascot: true })
}

const control = compactInput
const dropdown = compactFilterPicker
const iconButton =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:opacity-40'
type GraphDetailSnapshot = { root: string; snapshot: string | undefined; data: GitGraphDetail }
type GitGraphPageDirection = 'replace' | 'append' | 'prepend'
type GitGraphLayoutPage = GitGraphPage & {
  layoutAscending: boolean
  layoutFiltered?: boolean
  layoutLanes?: GraphLaneSlots
  layoutContinuation?: boolean
  layoutTruncated?: boolean
}
type GitGraphLocationIntent =
  | { kind: 'head'; ref: GitJumpRef; expandScope?: boolean }
  | { kind: 'branch'; branch: string; ref: GitJumpRef }
  | { kind: 'commit'; sha: string }

const GraphCell = memo(function GraphCell() {
  return <div data-git-graph-cell aria-hidden="true" className="h-full min-w-0" />
})

const graphViewportPosition = (
  rows: readonly GraphLayoutRow[],
  top: number,
  rowHeight: number,
  leadingRows: number,
) => {
  const rawIndex = Math.floor((top - leadingRows * rowHeight) / rowHeight)
  return {
    row: rawIndex >= 0 && rawIndex < rows.length ? rows[rawIndex] : null,
    index: Math.max(0, rawIndex),
    offset: rawIndex < 0 ? top : top - (rawIndex + leadingRows) * rowHeight,
  }
}

/**
 * A graph that fails to draw must not take the history view down with it: the
 * failure is reported to the shell dialog and the column simply stays empty.
 */
class GraphBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    reportFailure(error, 'graph')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const GraphLayer = memo(function GraphLayer({
  rows,
  width,
  ascending,
  head,
  visibleStart,
  visibleEnd,
  showWorkingNode,
  rowHeight = 28,
}: {
  rows: GraphLayoutRow[]
  width: number
  ascending: boolean
  head: string
  visibleStart: number
  visibleEnd: number
  showWorkingNode: boolean
  rowHeight?: number
}) {
  const pathsByRow = useMemo(
    () => graphRowPathsByRow(rows, ascending, rowHeight),
    [rows, ascending, rowHeight],
  )
  const paths = useMemo(
    () => graphVisiblePaths(pathsByRow, visibleStart, visibleEnd, rowHeight, true),
    [pathsByRow, visibleStart, visibleEnd, rowHeight, showWorkingNode],
  )
  const visibleNodes = useMemo(() => {
    const nodes = rows
      .slice(visibleStart, visibleEnd)
      .map((row, index) => ({ row, index: visibleStart + index }))
    if (!ascending && showWorkingNode && visibleStart === 1 && rows[0])
      nodes.unshift({ row: rows[0], index: 0 })
    return nodes.filter(({ row }) => !row.nodeOmitted)
  }, [rows, visibleStart, visibleEnd, showWorkingNode, ascending])
  if (!rows.length) return null
  const hiddenFirst = !showWorkingNode && rows[0]?.commit.sha === '*'
  const height =
    (rows.length - Number(hiddenFirst || (!showWorkingNode && rows.at(-1)?.commit.sha === '*'))) *
    rowHeight
  return (
    <div
      data-git-graph-clip
      data-git-graph-layer
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-0 min-w-0"
      style={{ width, height, overflow: 'hidden' }}
    >
      <svg
        data-git-graph
        viewBox={hiddenFirst ? `0 ${rowHeight} ${width} ${height}` : undefined}
        width={width}
        height={height}
        aria-hidden="true"
        className="block overflow-hidden"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths.map((path) => (
          <path
            key={path.id}
            data-git-graph-path={path.id}
            d={path.d}
            fill="none"
            stroke={path.working ? 'var(--c-muted)' : gitLaneColor(path.colorLane)}
            strokeWidth="1.5"
            strokeDasharray={path.dashed ? '3 2' : undefined}
          />
        ))}
        {visibleNodes.map(({ row, index }) => {
          const working = row.commit.sha === '*'
          const color = working ? 'var(--c-muted)' : gitLaneColor(row.colorLane)
          const isHead = !working && row.commit.sha === head
          return (
            <g key={`node-${row.commit.sha}`} data-git-graph-row={row.commit.sha}>
              <circle
                data-git-lane={row.lane}
                data-git-color-lane={row.colorLane}
                data-git-sha={row.commit.sha}
                cx={graphLaneX(row.lane)}
                cy={index * rowHeight + graphNodeCenterY(rowHeight)}
                r={working || isHead ? 4 : 3}
                fill={working || isHead ? 'var(--c-bg)' : color}
                stroke={color}
                strokeWidth="2"
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
})

export function GitGraphView({
  root,
  hideToolbar = false,
}: {
  root: string
  hideToolbar?: boolean
}) {
  const [laneForegrounds, setLaneForegrounds] = useState<string[]>([])
  useLayoutEffect(() => {
    const refresh = () => {
      const next = applyGitLanePalette()
      setLaneForegrounds((current) =>
        current.every((color, index) => color === next[index]) && current.length === next.length
          ? current
          : next,
      )
    }
    refresh()
    window.addEventListener('gitgt:palette', refresh)
    return () => window.removeEventListener('gitgt:palette', refresh)
  }, [])
  const identityEmail = useGit((s) => s.identities[root]?.effective.email)
  const density = useSettings((s) => s.graphDensity),
    ROW_HEIGHT = { compact: 22, default: 28, comfortable: 36 }[density]
  const t = useT()
  const aiEnabled = useAiAvailable()
  const aiSummary = aiLabel(currentLocale(), 'AI 总结')
  const { view: remembered, patch: rememberView } = useRepositoryView(root)
  const saved = navigation.get(root)
  const [filtersLocked, setFiltersLocked] = useState(saved?.filtersLocked ?? false)
  const lockVersion = useRef(0)
  const lockLabel = t(filtersLocked ? 'git.graph.unlockFilters' : 'git.graph.lockFilters')
  const [scope, setScope] = useState<ViewState['scope']>(saved?.scope ?? remembered.scope ?? 'all'),
    [remoteMode, setRemoteMode] = useState<RefVisibility>(
      saved?.remoteMode ??
        remembered.remoteMode ??
        ((saved?.remote ?? remembered.remote ?? true) ? 'all' : 'none'),
    )
  const [sources, setSources] = useState<string[]>([])
  const [source, setSource] = useState(saved?.remoteSource ?? remembered.remoteSource ?? '')
  const remoteSource = source
  const remote = remoteMode !== 'none'
  const [tagMode, setTagMode] = useState<RefVisibility>(
    saved?.tagMode ??
      remembered.tagMode ??
      ((saved?.tags ?? remembered.tags ?? true) ? 'all' : 'none'),
  )
  const tags = tagMode !== 'none'
  const [columnWidths, setColumnWidths] = useState<number[] | null>(
    saved?.columns?.length === 5 ? resizeGitGraphColumn(saved.columns, 0, 0) : null,
  )
  const header = useRef<HTMLDivElement>(null)
  const automaticColumns = columnWidths === null
  const [measuredWidths, setMeasuredWidths] = useState<number[] | null>(null)
  const [branch, setBranch] = useState(saved?.branch ?? remembered.branch ?? ''),
    [suspended, setSuspended] = useState(false)
  const [ascending, setAscending] = useState(saved?.ascending ?? remembered.ascending ?? false),
    [search, setSearch] = useState(saved?.search ?? '')
  const [reload, setReload] = useState(0)
  const epoch = useTabs((s) => s.diffEpoch[root] ?? 0)
  const signature = JSON.stringify([
    root,
    scope,
    branch,
    remoteSource,
    remoteMode,
    tagMode,
    ascending,
    search,
  ])
  const code = useGitCodeSearch(root, JSON.stringify([signature, epoch, reload, suspended]), {
    scope,
    branch: scope === 'branch' ? branch : null,
    remoteSource: remoteSource || null,
    remote,
    relatedRemotes: remoteMode === 'local',
    remoteTags: tagMode === 'all',
  })
  const codeMode = code.draft !== null
  const codeActive = code.results !== null
  // Leave the current graph and selection intact until the first code page is ready.
  const codePages = code.results?.pages.length || code.results?.error ? code.results.pages : null
  const codeView = codePages !== null
  const inputValue = code.draft ?? search
  const searchHint = t(codeMode ? 'git.search.codeHint' : 'git.graph.search')
  // Consume the handoff in the resident list, not in a second state slot
  // that would keep an evicted page alive for the lifetime of the tab.
  const [historyPages, setPages] = useState<GitGraphLayoutPage[]>(() => {
    const handoff: (GitGraphPage & Partial<GitGraphLayoutPage>) | undefined = takeGitGraph(
      root,
      signature,
    )
    if (!handoff) return []
    return [
      {
        ...handoff,
        layoutAscending: handoff.layoutAscending ?? ascending,
        layoutFiltered: handoff.layoutFiltered ?? Boolean(search.trim()),
        layoutLanes: handoff.layoutLanes ?? (handoff.offset === 0 ? [] : undefined),
        layoutTruncated: handoff.layoutTruncated ?? false,
      },
    ]
  })
  const pages: GitGraphLayoutPage[] = codePages ?? historyPages
  const [historyInfo, setInfo] = useState<GitGraphPage | null>(() =>
    historyPages[0] ? { ...historyPages[0], commits: [], refs: [] } : null,
  )
  const info = code.results?.pages[0] ?? historyInfo
  const [selected, setSelected] = useState(saved?.selected ?? '')
  const comparison = useGitComparison(root)
  const [multiSelected, setMultiSelected] = useState<string[]>([])
  const selectionAnchor = useRef('')
  const presentedSignature = useRef(pages.length ? signature : '')
  // Keep showing old rows during a transition, but never extend them with
  // another query's pages or cache them under that query when switching tabs.
  const pageMatches = !codeView && presentedSignature.current === signature
  const [resultTransitionRevision, setResultTransitionRevision] = useState(0)
  const handoffState = useRef({ signature, pages })
  handoffState.current = { signature, pages: pageMatches ? pages : [] }
  const searchInput = useRef<HTMLInputElement>(null)
  const [searchMenu, setSearchMenu] = useState<{
    x: number
    y: number
    anchor: HTMLElement
  } | null>(null)
  const [scrollTarget, setScrollTarget] = useState('')
  const restoredNavigation = useRef(saved)
  const initialPositionPending = useRef(!saved?.anchor && !saved?.selected)
  const pendingLocationIntent = useRef<GitGraphLocationIntent | null>(null)
  const scrollOffset = useRef<number | null>(null)
  const programmaticScroll = useRef(false)
  const pendingPageShift = useRef<{ rows: number; generation: number } | null>(null)
  const scrollToStartGeneration = useRef<number | null>(null)
  const scrollToEndGeneration = useRef<number | null>(null)
  const pageReadPending = useRef(false)
  const pendingQueryTimer = useRef<number | undefined>(undefined)
  const pendingReadRecovery = useRef(false)
  const pendingFilterRecovery = useRef<string | null>(null)
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('')
  const [orderLoading, setOrderLoading] = useState(false),
    [filterLoading, setFilterLoading] = useState<false | 'search' | 'filter'>(false)
  const [detail, setDetail] = useState<GraphDetailSnapshot | null>(null),
    [files, setFiles] = useState<GitFile[]>([]),
    [filesKey, setFilesKey] = useState(''),
    [filePageAction, setFilePageAction] = useState<'loading' | 'more' | 'retry' | null>(null)
  const [file, setFile] = useState(''),
    [parentSelection, setParentSelection] = useState<{ sha: string; parent: string | null }>({
      sha: '',
      parent: null,
    }),
    [patch, setPatch] = useState(''),
    [diffError, setDiffError] = useState(''),
    [diffKey, setDiffKey] = useState('')
  const parent = parentSelection.sha === selected ? parentSelection.parent : null
  const setParent = (value: string | null) => setParentSelection({ sha: selected, parent: value })
  const [view, setView] = useState<'unified' | 'split' | 'blame'>('unified'),
    [height, setHeight] = useState(gitGraphPaneSize('history', saved?.history)),
    [width, setWidth] = useState(gitGraphPaneSize('detailsWidth', saved?.detailsWidth)),
    [filesHeight, setFilesHeight] = useState(gitGraphPaneSize('filesHeight', saved?.filesHeight))
  const [viewport, setViewport] = useState({ top: 0, height: 300 }),
    [menu, setMenu] = useState<{
      x: number
      y: number
      commit: GitGraphCommit
      shownLabels: string[]
    } | null>(null)
  const [repositoryDialog, setRepositoryDialog] = useState<'push' | 'branches' | null>(null)
  const [workflowDialog, setWorkflowDialog] = useState<GitDialog | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tagsDialog, setTagsDialog] = useState<{ browse: boolean; target?: string } | null>(null)
  const [fileMode, setFileMode] = useState<'list' | 'tree'>(saved?.fileMode ?? 'list')
  const [toolsMenu, setToolsMenu] = useState<{ x: number; y: number; anchor: HTMLElement } | null>(
    null,
  )
  const [dateSortMenu, setDateSortMenu] = useState<{ x: number; y: number } | null>(null)
  const [extraRefs, setExtraRefs] = useState<{
    x: number
    y: number
    sha: string
    anchor: HTMLElement
    names: string[]
  } | null>(null)
  const [dialog, setDialog] = useState<GitHistoryDialog | null>(null),
    [returnBranch, setReturnBranch] = useState(saved?.returnBranch ?? '')
  const fileDetails = useRef<HTMLDivElement>(null)
  const table = useRef<HTMLDivElement>(null),
    container = useRef<HTMLDivElement>(null),
    copyId = useRef(''),
    queryId = useRef(''),
    generation = useRef(0),
    filesOffset = useRef(0),
    filesId = useRef(''),
    filesVersion = useRef(0),
    stateRef = useRef<ViewState>(
      saved ?? {
        scope: 'all',
        branch: '',
        returnBranch: '',
        remote: false,
        ascending: false,
        search: '',
        selected: '',
        offset: 0,
      },
    )
  const cancelMessageCopy = useCallback(() => {
    if (!copyId.current) return
    void api.gitCancelRead(copyId.current).catch(() => {})
    copyId.current = ''
  }, [])
  const sidebarVisible = useSettings((s) => s.sidebarVisible),
    activityView = useUi((s) => s.activityView),
    activeRoot = useWorkspace((s) => s.activeRootId)
  const commitOpen = sidebarVisible && activityView === 'git' && activeRoot === root
  const busy = useGit((s) => s.busy)
  const status = useGit((s) => s.statuses[root])
  const graphHead = pages[0]?.head || status?.head || info?.head || ''
  const validRoot =
    useWorkspace((state) => state.roots.some((item) => item.id === root && item.isGitRepo)) &&
    status?.isRepo !== false
  const archive = useCommitArchive(root, suspended || !validRoot)
  useEffect(() => {
    if (!validRoot) {
      const tabs = useTabs.getState()
      const id = tabs.tabs.find((tab) => tab.root === root && tab.kind === 'git-graph')?.id
      if (id) void tabs.close(id, true)
    }
  }, [root, validRoot])
  const pageSize = budget.gitGraphPage()
  const hasWorking = Boolean(
    status &&
    status.changes.length +
      status.staged.length +
      status.untracked.length +
      status.conflicts.length >
      0,
  )
  const workingSubject = t('git.graph.working')
  const workingCommit: GitGraphCommit = useMemo(
    () => ({
      sha: '*',
      parents: graphHead ? [graphHead] : [],
      subject: workingSubject,
      author: '',
      email: '',
      time: 0,
    }),
    [graphHead, workingSubject],
  )
  const searching = codeView || Boolean(search.trim())
  const previousCommits = useRef<GitGraphCommit[]>([])
  const commits = useMemo(() => {
    const next = pages.flatMap((page) => page.commits)
    const old = previousCommits.current
    if (
      old.length === next.length &&
      next.every(
        (commit, index) =>
          commit.sha === old[index].sha &&
          commit.subject === old[index].subject &&
          commit.author === old[index].author &&
          commit.email === old[index].email &&
          commit.time === old[index].time &&
          commit.parentsTruncated === old[index].parentsTruncated &&
          commit.parents.length === old[index].parents.length &&
          commit.parents.every((sha, p) => sha === old[index].parents[p]),
      )
    )
      return old
    previousCommits.current = next
    return next
  }, [pages])
  const selectedCommit = commits.find((commit) => commit.sha === selected)
  // A SHA pins content and parents, not labels. Keep the diff while refreshing the
  // complete references; graph rows may omit filtered tags and remote branches.
  const snapshot = info?.snapshot
  const selectedContent = detail?.root === root && detail.data.sha === selected ? detail.data : null
  const selectedFullDetail = detail?.snapshot === snapshot ? selectedContent : null
  const selectedDetail =
    selectedContent ?? (selectedCommit ? { ...selectedCommit, body: '' } : null)
  const selectedParent = selectedDetail?.parents.includes(parent ?? '')
    ? parent
    : (selectedDetail?.parents[0] ?? null)
  const selectedSha = selectedDetail?.sha ?? ''
  const selectedFilesKey =
    selected === '*' ? '*' : selected && selectedDetail ? `${selected}:${selectedParent ?? ''}` : ''
  const visibleFiles = filesKey === selectedFilesKey ? files : []
  // The bounded page window may evict the previous selection.
  const visibleFileEntry = visibleFiles.find((item) => item.path === file) ?? visibleFiles[0]
  const visibleFile = visibleFileEntry?.path ?? ''
  const image = isImagePath(visibleFile)
  const whitespace = useGitWhitespace(!!visibleFile && !image && view !== 'blame')
  const filesLoading = Boolean(
    selected && selected !== '*' && (!selectedDetail || filesKey !== selectedFilesKey),
  )
  const selectedDiffKey =
    visibleFile && selected
      ? `${selected}\u0000${selectedParent ?? ''}\u0000${visibleFile}\u0000${whitespace.enabled}`
      : ''
  const visibleDiffError = selectedDiffKey && diffKey === selectedDiffKey ? diffError : ''
  const diffLoading = Boolean(visibleFile && selectedDiffKey && diffKey !== selectedDiffKey)
  const firstOffset = pages[0]?.offset ?? 0
  const baseline = pages[0]?.baseline ?? info?.baseline ?? info?.head ?? ''
  // Keep drawing the sort and search mode belonging to the resident pages
  // until a replacement query commits, so rows and graph paths change together.
  const displayedAscending = !codeView && (pages[0]?.layoutAscending ?? ascending)
  const displayedSearching = pages[0]?.layoutFiltered ?? searching
  const newestPageResident = displayedAscending
    ? pages.at(-1)?.hasMore === false
    : firstOffset === 0
  const renderWorking = hasWorking && !displayedSearching && newestPageResident
  const layoutOffset = displayedAscending ? (newestPageResident ? 0 : undefined) : firstOffset
  const reserveBaselineForQueryRef = useRef(searching)
  reserveBaselineForQueryRef.current = searching
  const previousWorkingQuery = useRef({ hasWorking, searching })
  useEffect(() => {
    const previous = previousWorkingQuery.current
    previousWorkingQuery.current = { hasWorking, searching }
    if (
      previous.hasWorking === hasWorking ||
      previous.searching !== searching ||
      searching ||
      layoutOffset === 0
    )
      return
    setReload((revision) => revision + 1)
  }, [hasWorking, searching, layoutOffset])
  const knownClean = Boolean(status) && !hasWorking
  const layoutBoundaryPage = displayedAscending ? pages.at(-1) : pages[0]
  const layoutInitialLanes = layoutBoundaryPage?.layoutLanes
  const layoutContinuation =
    layoutBoundaryPage?.layoutContinuation ??
    (displayedAscending
      ? Boolean(layoutBoundaryPage?.hasMore)
      : (layoutBoundaryPage?.offset ?? 0) > 0 && layoutInitialLanes === undefined)
  const layoutState = useMemo(() => {
    const seededWorkingLane = graphHasWorkingRouteForHead(layoutInitialLanes ?? [], graphHead)
    const workingRouteInput = {
      enabled: hasWorking,
      searching: displayedSearching,
      ascending: displayedAscending,
      firstPageOffset: layoutOffset,
      head: graphHead,
      baseline,
      availableCommits: commits,
      seededWorkingLane,
    }
    const connectWorking = shouldConnectWorkingTreeRoute(workingRouteInput)
    const reserveWorkingLane = shouldReserveWorkingTreeLane(workingRouteInput)
    return layoutGitGraphWithState(
      reserveWorkingLane ? [workingCommit, ...commits] : commits,
      displayedAscending,
      displayedSearching,
      layoutContinuation,
      layoutInitialLanes ?? [],
      baseline,
      layoutBoundaryPage?.layoutTruncated ?? false,
      'rows',
      displayedSearching,
      connectWorking,
    )
  }, [
    commits,
    layoutOffset,
    displayedAscending,
    layoutInitialLanes,
    layoutContinuation,
    layoutBoundaryPage?.layoutTruncated,
    displayedSearching,
    hasWorking,
    renderWorking,
    workingCommit,
    graphHead,
    info?.baseline,
    baseline,
  ])
  const layout = layoutState.rows
  const graphTruncated = layoutState.truncated
  const rows = useMemo(() => layout.filter((row) => row.commit.sha !== '*'), [layout])
  const rowIds = useMemo(() => rows.map((row) => row.commit.sha), [rows])
  const selectedIds = useMemo(
    () => new Set(multiSelected.length ? multiSelected : [selected]),
    [multiSelected, selected],
  )
  useEffect(() => {
    setMultiSelected([])
    selectionAnchor.current = ''
  }, [signature, root, aiEnabled])
  useEffect(() => {
    if (!multiSelected.includes(selected)) setMultiSelected([])
  }, [selected])
  const selectRow = (
    sha: string,
    gesture: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
  ) => {
    if (!(gesture.ctrlKey || gesture.metaKey || (aiEnabled && gesture.shiftKey))) {
      selectionAnchor.current = sha
      setMultiSelected([])
      setSelected(sha)
      return
    }
    const result = selectListedRows(
      rowIds,
      multiSelected.length ? multiSelected : [selected],
      selectionAnchor.current || selected,
      sha,
      gesture,
    )
    selectionAnchor.current = result.anchor
    setMultiSelected(aiEnabled ? result.paths : result.paths.slice(-2))
    setSelected(result.paths.includes(sha) ? sha : (result.paths.at(-1) ?? ''))
  }

  const leadingRows = renderWorking && !displayedAscending ? 1 : 0
  const markerIndex = displayedAscending ? rows.length : 0
  useEffect(() => {
    const target = gitGraphJumpTargets.get(root)
    if (!target || target !== selected || presentedSignature.current !== signature) return
    if (target === '*') {
      if (!renderWorking) {
        if (!knownClean) return
        // The worktree became clean while the page was loading. Do not leave a hidden target.
        const fallback = layout.find((row) => row.commit.sha === info?.head) ?? layout[0]
        setSelected(fallback?.commit.sha ?? '')
        setScrollTarget(fallback?.commit.sha ?? '')
      }
    } else if (!layout.some((row) => row.commit.sha === target)) return
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
  }, [root, selected, signature, layout, renderWorking, knownClean, info?.head])
  const metadata =
    info && status?.isRepo
      ? {
          ...info,
          head: status.head || info.head,
          branch: status.branch === '(detached)' ? '' : status.branch,
        }
      : info
  const previousRefs = useRef(new Map<string, GitGraphRef[]>())
  const refs = useMemo(() => {
    const refs = new Map<string, GitGraphRef[]>()
    for (const ref of prioritizeGitRefs(
      pages.flatMap((page) => page.refs),
      remote,
      tags,
      tagMode === 'all',
    )) {
      const list = refs.get(ref.sha) ?? []
      list.push(ref)
      refs.set(ref.sha, list)
    }
    for (const [sha, list] of refs) {
      const previous = previousRefs.current.get(sha)
      if (
        previous?.length === list.length &&
        list.every(
          (ref, index) =>
            ref.name === previous[index].name &&
            ref.sha === previous[index].sha &&
            ref.kind === previous[index].kind &&
            ref.ahead === previous[index].ahead &&
            ref.behind === previous[index].behind,
        )
      )
        refs.set(sha, previous)
    }
    previousRefs.current = refs
    return refs
  }, [pages, remote, tags, tagMode])
  const actualTop = table.current?.scrollTop ?? viewport.top
  const actualPosition = graphViewportPosition(rows, actualTop, ROW_HEIGHT, leadingRows)
  stateRef.current = {
    filtersLocked,
    history: height,
    detailsWidth: width,
    filesHeight,
    fileMode,
    tags,
    remoteMode,
    tagMode,
    columns: columnWidths ?? undefined,
    scope,
    branch,
    returnBranch,
    remoteSource: source,
    remote,
    ascending,
    search,
    selected,
    offset: codeView
      ? 0
      : pages.length
        ? pages[0].offset + Math.floor(actualPosition.index / pageSize) * pageSize
        : (saved?.offset ?? 0),
    anchor: codeView ? undefined : actualPosition.row?.commit.sha,
    scrollOffset: actualPosition.offset,
  }
  useEffect(() => {
    const changed = (event: Event) => {
      const change = (event as CustomEvent<RemoteChange>).detail
      if (change?.root !== root || change.previous === change.name) return
      const { previous, name } = change
      setSources((current) => {
        const next = new Set(current)
        if (previous) next.delete(previous)
        if (name) next.add(name)
        return [...next].sort()
      })
      // Configuration changes preserve the user's choice even with filters locked.
      if (previous && stateRef.current.remoteSource === previous) {
        generation.current++
        stateRef.current.remoteSource = name ?? ''
        setSource(name ?? '')
      }
    }
    window.addEventListener('gitgt:remotes-changed', changed)
    return () => window.removeEventListener('gitgt:remotes-changed', changed)
  }, [root])
  const querySignature = JSON.stringify([
    root,
    scope,
    branch,
    remoteSource,
    remoteMode,
    tagMode,
    ascending,
    search,
    epoch,
  ])
  const loadedQuery = useRef('')
  const restoredSignature = useRef(
    JSON.stringify([root, scope, branch, remoteSource, remoteMode, tagMode, ascending, search]),
  )
  const resolvedQuery = useRef<{ signature: string; page: GitGraphPage } | null>(null)
  const load = useCallback(
    async (
      offset: number,
      direction: GitGraphPageDirection = 'replace',
      anchor?: { sha?: string; offset: number; center?: boolean },
      prefetched?: GitGraphPage,
      attempt = 0,
      scrollToStart = false,
      filterTransition = false,
      locationIntent?: GitGraphLocationIntent,
      scrollToEnd = false,
    ): Promise<void> => {
      const extending = direction !== 'replace'
      if (suspended || codeView || (extending && (!pageMatches || pageReadPending.current))) return
      pageReadPending.current = true
      const version = ++generation.current
      if (direction === 'replace') {
        scrollToStartGeneration.current = scrollToStart ? version : null
        scrollToEndGeneration.current = scrollToEnd ? version : null
      }
      if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
      const id = `graph:${crypto.randomUUID()}`
      queryId.current = id
      setLoading(true)
      setError('')
      let pageResolved = false
      try {
        // A lock applied during a native lookup must also veto its late result.
        const versionAtStart = lockVersion.current
        const lockedAtStart = stateRef.current.filtersLocked
        const canExpand = () => !lockedAtStart && versionAtStart === lockVersion.current
        const target = direction === 'replace' ? gitGraphJumpTargets.get(root) : undefined
        const followingHead = target != null && gitGraphFollowTargets.get(root) === target
        const jumpRef =
          canExpand() && target && target !== '*' ? gitGraphJumpRefs.get(root) : undefined
        let query = {
          scope,
          branch: scope === 'branch' ? branch : null,
          remoteSource: remoteSource || null,
          total: extending ? info?.total : null,
          remote,
          relatedRemotes: remoteMode === 'local',
          remoteTags: tagMode === 'all',
          ascending,
          search: search.trim(),
          ...(direction === 'prepend'
            ? precedingGraphPage(pages[0].offset, pageSize)
            : { offset, limit: pageSize }),
          snapshot: extending ? (info?.snapshot ?? null) : null,
          light: lightMemory(),
          includeLayoutSeed:
            direction === 'replace' ||
            (!ascending && direction === 'prepend') ||
            (ascending && direction === 'append'),
        }
        const seekWorking = target === '*' || Boolean(anchor && !anchor.sha)
        const seekWorkingEnd = ascending && seekWorking
        if (seekWorking && !ascending) query.offset = 0
        if (scrollToEnd || seekWorkingEnd) {
          const countPage = await api.gitGraphPage(root, id, {
            ...query,
            ascending: true,
            offset: 0,
            limit: 1,
            snapshot: null,
            total: null,
            includeLayoutSeed: false,
          })
          if (version !== generation.current) return
          const total = countPage.total ?? 0
          query = {
            ...query,
            offset: Math.max(0, total - pageSize),
            snapshot: countPage.snapshot,
            total,
          }
        }
        let located = target === '*' ? undefined : target || anchor?.sha
        let scopeTarget = ''
        if (direction === 'replace' && !target && locationIntent) {
          scopeTarget =
            locationIntent.kind === 'branch'
              ? await api.gitBranchTip(root, locationIntent.branch, id, 'local')
              : locationIntent.kind === 'commit'
                ? locationIntent.sha
                : useGit.getState().statuses[root]?.head || info?.head || ''
          if (version !== generation.current) return
          located = scopeTarget || undefined
        }
        let initialHeadTarget = ''
        const restored =
          direction === 'replace' && !target && !anchor && !locationIntent && !scrollToEnd
            ? restoredNavigation.current
            : undefined
        let page =
          (!seekWorking || (!ascending && prefetched?.offset === 0) ? prefetched : undefined) ??
          (located
            ? await api.gitGraphLocate(root, id, query, located)
            : await api.gitGraphPage(root, id, query))
        // A cancelled read may still resolve. Never start a new native job with its old ID.
        if (version !== generation.current) return
        const availableSources = page?.sources ?? info?.sources
        if (direction === 'replace' && locationIntent?.kind === 'head' && !scopeTarget && page) {
          scopeTarget = page.head || ''
          located = scopeTarget || undefined
          if (scopeTarget && !page.commits.some((commit) => commit.sha === scopeTarget)) {
            const locatedHead = await api.gitGraphLocate(root, id, query, scopeTarget)
            if (version !== generation.current) return
            page = locatedHead?.commits.some((commit) => commit.sha === scopeTarget)
              ? locatedHead
              : null
          }
        }
        // On a fresh view there is no saved anchor to restore. Resolve the
        // active tip before publishing the first page in either date order.
        if (
          direction === 'replace' &&
          !target &&
          !anchor &&
          !locationIntent &&
          !scrollToEnd &&
          initialPositionPending.current &&
          offset === 0 &&
          page
        ) {
          const initialTarget =
            scope === 'branch' && branch
              ? await api.gitBranchTip(root, branch, id, 'local')
              : page.head
          if (version !== generation.current) return
          initialHeadTarget = initialTarget || ''
          located = initialHeadTarget || located
          if (initialTarget && !page.commits.some((commit) => commit.sha === initialTarget)) {
            const locatedHead = await api.gitGraphLocate(root, id, query, initialTarget)
            if (version !== generation.current) return
            page = locatedHead?.commits.some((commit) => commit.sha === initialTarget)
              ? locatedHead
              : null
          }
        }
        if (
          restored?.anchor &&
          page &&
          !page.commits.some((commit) => commit.sha === restored.anchor)
        )
          page = (await api.gitGraphLocate(root, id, query, restored.anchor)) ?? page
        const fallbackTarget = target && target !== '*' ? target : scopeTarget || initialHeadTarget
        if (fallbackTarget && page && !page.commits.some((commit) => commit.sha === fallbackTarget))
          page = null
        if (
          fallbackTarget &&
          page &&
          jumpRef &&
          !gitJumpReferenceAllowed(
            {
              scope,
              branch,
              remoteSource,
              remoteMode,
              tagMode,
              search: search.trim(),
              currentBranch: metadata?.branch ?? page.branch,
            },
            jumpRef,
            fallbackTarget,
            page.refs,
            page.sources ?? availableSources,
          )
        )
          page = null
        if (!page && fallbackTarget && canExpand()) {
          for (const candidate of gitJumpFilterCandidates(
            { scope, branch, remoteSource, remoteMode, tagMode, search: search.trim() },
            locationIntent?.kind === 'commit' ? undefined : (locationIntent?.ref ?? jumpRef),
            Boolean(
              locationIntent && !(locationIntent.kind === 'head' && locationIntent.expandScope),
            ),
            availableSources,
          )) {
            const expanded = await api.gitGraphLocate(
              root,
              id,
              {
                ...query,
                scope: candidate.scope,
                branch: candidate.scope === 'branch' ? candidate.branch : null,
                remoteSource: candidate.remoteSource || null,
                remote: candidate.remoteMode !== 'none',
                relatedRemotes: candidate.remoteMode === 'local',
                remoteTags: candidate.tagMode === 'all',
                search: candidate.search,
              },
              fallbackTarget,
            )
            if (version !== generation.current) return
            if (!canExpand()) break
            if (!expanded?.commits.some((commit) => commit.sha === fallbackTarget)) continue
            // An earlier relaxation can find the same SHA without exposing the requested ref.
            if (
              jumpRef &&
              !gitJumpReferenceAllowed(
                { ...candidate, currentBranch: metadata?.branch ?? expanded.branch },
                jumpRef,
                fallbackTarget,
                expanded.refs,
                expanded.sources ?? availableSources,
              )
            )
              continue
            resolvedQuery.current = {
              signature: JSON.stringify([
                root,
                candidate.scope,
                candidate.branch,
                candidate.remoteSource,
                candidate.remoteMode,
                candidate.tagMode,
                ascending,
                candidate.search,
                epoch,
              ]),
              page: expanded,
            }
            setScope(candidate.scope)
            setBranch(candidate.branch)
            setRemoteMode(candidate.remoteMode)
            setTagMode(candidate.tagMode)
            setSource(candidate.remoteSource)
            setSearch(candidate.search)
            rememberView({
              scope: candidate.scope,
              branch: candidate.branch,
              remoteSource: candidate.remoteSource,
              remoteMode: candidate.remoteMode,
              tagMode: candidate.tagMode,
              remote: candidate.remoteMode !== 'none',
              tags: candidate.tagMode !== 'none',
            })
            return
          }
        }
        const anchorExcluded = !page && Boolean(anchor?.sha) && !target
        let anchorFallback: string | undefined
        if (anchorExcluded) {
          const head =
            scope === 'branch' && branch
              ? await api.gitBranchTip(root, branch, id, 'local')
              : useGit.getState().statuses[root]?.head || info?.head
          if (version !== generation.current) return
          anchorFallback = head || undefined
          page = head ? await api.gitGraphLocate(root, id, query, head) : null
          if (version !== generation.current) return
          if (!page) page = await api.gitGraphPage(root, id, { ...query, offset: 0 })
        }
        if (version !== generation.current) return
        if (!page) {
          if (target && gitGraphJumpTargets.get(root) === target) {
            if (stateRef.current.filtersLocked) showUnlockHint()
            gitGraphJumpTargets.delete(root)
            gitGraphJumpRefs.delete(root)
            gitGraphFollowTargets.delete(root)
          }
          if (locationIntent && pendingLocationIntent.current === locationIntent)
            pendingLocationIntent.current = null
          return
        }
        const fallbackInPage =
          anchorFallback && page.commits.some((commit) => commit.sha === anchorFallback)
            ? anchorFallback
            : undefined
        const destinationTarget = target ?? (scopeTarget || initialHeadTarget || undefined)
        pageResolved = true
        const { layoutSeed, ...pageWithoutSeed } = page
        let layoutPage: GitGraphLayoutPage = {
          ...pageWithoutSeed,
          layoutAscending: ascending,
          layoutFiltered: Boolean(search.trim()),
        }
        const layoutSeedCount = ascending
          ? Math.max(
              0,
              (page.total ?? page.offset + page.commits.length) - page.offset - page.commits.length,
            )
          : page.offset
        const baselineSha = page.baseline ?? info?.baseline ?? info?.head ?? ''
        if (!ascending && page.offset === 0) {
          layoutPage = {
            ...layoutPage,
            layoutLanes: [],
            layoutContinuation: false,
            layoutTruncated: false,
          }
        } else if (layoutSeed !== undefined) {
          const seedCommits = layoutSeed.map((commit) => ({
            ...commit,
            subject: '',
            author: '',
            email: '',
            time: 0,
          }))
          const statusAtRead = useGit.getState().statuses[root]
          const hasWorkingAtRead = Boolean(
            statusAtRead &&
            statusAtRead.changes.length +
              statusAtRead.staged.length +
              statusAtRead.untracked.length +
              statusAtRead.conflicts.length >
              0,
          )
          const seedCommitsAndPage = [...seedCommits, ...page.commits]
          const seedRouteInput = {
            enabled: hasWorkingAtRead,
            searching: Boolean(search.trim()),
            ascending,
            firstPageOffset: ascending ? (page.hasMore ? undefined : 0) : page.offset,
            head: page.head || statusAtRead?.head || info?.head,
            baseline: baselineSha,
            availableCommits: seedCommitsAndPage,
            completeLayoutSeed: true,
          }
          const reserveWorkingLane = shouldReserveWorkingTreeLane(seedRouteInput)
          const connectWorking = shouldConnectWorkingTreeRoute(seedRouteInput)
          const seededWorkingCommit = reserveWorkingLane
            ? { ...workingCommit, parents: page.head ? [page.head] : workingCommit.parents }
            : null
          const seeded = layoutGitGraphWithState(
            seededWorkingCommit ? [seededWorkingCommit, ...seedCommits] : seedCommits,
            false,
            Boolean(search.trim()),
            false,
            [],
            baselineSha,
            false,
            'lanes',
            reserveBaselineForQueryRef.current,
            connectWorking,
          )
          layoutPage = {
            ...layoutPage,
            layoutLanes: seeded.lanes,
            layoutContinuation: false,
            layoutTruncated: seeded.truncated,
          }
        } else if (!ascending && direction === 'append' && pages.length > 0) {
          const firstPage = pages[0]
          const initialLanes = firstPage.layoutLanes ?? []
          const continuation =
            firstPage.layoutContinuation ??
            (firstPage.offset > 0 && firstPage.layoutLanes === undefined)
          const precedingCommits = pages.flatMap((resident) => resident.commits)
          const statusAtRead = useGit.getState().statuses[root]
          const hasWorkingAtRead = Boolean(
            statusAtRead &&
            statusAtRead.changes.length +
              statusAtRead.staged.length +
              statusAtRead.untracked.length +
              statusAtRead.conflicts.length >
              0,
          )
          const precedingHead = firstPage.head || statusAtRead?.head || info?.head
          const precedingRouteInput = {
            enabled: hasWorkingAtRead,
            searching: Boolean(search.trim()),
            ascending,
            firstPageOffset: firstPage.offset,
            head: precedingHead,
            baseline: firstPage.baseline ?? info?.baseline ?? info?.head ?? '',
            availableCommits: precedingCommits,
            seededWorkingLane: graphHasWorkingRouteForHead(initialLanes, precedingHead),
          }
          const reserveWorkingLane = shouldReserveWorkingTreeLane(precedingRouteInput)
          const connectWorking = shouldConnectWorkingTreeRoute(precedingRouteInput)
          const replayWorkingCommit = reserveWorkingLane
            ? {
                ...workingCommit,
                parents: precedingRouteInput.head
                  ? [precedingRouteInput.head]
                  : workingCommit.parents,
              }
            : null
          const preceding = layoutGitGraphWithState(
            replayWorkingCommit ? [replayWorkingCommit, ...precedingCommits] : precedingCommits,
            false,
            Boolean(search.trim()),
            continuation,
            initialLanes,
            firstPage.baseline ?? info?.baseline ?? info?.head ?? '',
            firstPage.layoutTruncated ?? false,
            'lanes',
            reserveBaselineForQueryRef.current,
            connectWorking,
          )
          layoutPage = {
            ...layoutPage,
            layoutLanes: preceding.lanes,
            layoutContinuation: continuation,
            layoutTruncated: preceding.truncated,
          }
        } else if (query.includeLayoutSeed) {
          layoutPage = {
            ...layoutPage,
            layoutLanes: [],
            layoutContinuation: layoutSeedCount > 0,
            layoutTruncated: false,
          }
        }
        if (destinationTarget) {
          // A requested destination is not a browse animation. Land it directly
          // below the sticky header so it cannot stop between the old viewport
          // and the selected HEAD or branch tip.
          scrollOffset.current = followingHead || locationIntent || initialHeadTarget ? 0 : null
          setSelected(destinationTarget)
          setScrollTarget(destinationTarget)
        }
        if (
          locationIntent &&
          locationIntent.kind !== 'commit' &&
          pendingLocationIntent.current === locationIntent &&
          scopeTarget &&
          page.commits.some((commit) => commit.sha === scopeTarget)
        ) {
          gitGraphJumpTargets.set(root, scopeTarget)
          gitGraphJumpRefs.set(root, locationIntent.ref)
          pendingLocationIntent.current = null
        } else if (locationIntent && pendingLocationIntent.current === locationIntent) {
          pendingLocationIntent.current = null
        }
        if (version !== generation.current) return
        if (direction === 'replace') initialPositionPending.current = false
        if (restored) {
          restoredNavigation.current = undefined
          if (restored.anchor && page.commits.some((commit) => commit.sha === restored.anchor)) {
            scrollOffset.current = restored.scrollOffset ?? 0
            setScrollTarget(restored.anchor)
          }
        }
        if (page.sources) {
          const next = page.sources
          setSources((current) =>
            current.length === next.length && current.every((name, index) => name === next[index])
              ? current
              : next,
          )
          // A refresh can discover an external removal. A vanished remote is no
          // longer a valid filter. Keep the scope, visibility, search and lock.
          if (source && !next.includes(source)) {
            updateGitGraphRemote(root, source, null)
            setSource('')
          }
        }
        loadedQuery.current = querySignature
        presentedSignature.current = signature
        pendingReadRecovery.current = false
        if (direction === 'replace') setInfo({ ...pageWithoutSeed, commits: [], refs: [] })
        if (direction === 'prepend')
          pendingPageShift.current = { rows: page.commits.length, generation: version }
        else if (direction === 'append' && pages.length >= budget.gitGraphPages())
          pendingPageShift.current = { rows: -pages[0].commits.length, generation: version }
        if (
          direction === 'replace' &&
          (filterTransition ||
            (pages[0] && pages[0].layoutAscending !== layoutPage.layoutAscending))
        )
          setResultTransitionRevision((revision) => revision + 1)
        setPages((current) =>
          direction === 'prepend'
            ? trimGitGraphPages([layoutPage, ...current], 'start')
            : direction === 'append'
              ? trimGitGraphPages([...current, layoutPage])
              : [layoutPage],
        )
        setSelected(
          (current) =>
            destinationTarget ||
            (anchorExcluded && current === anchor?.sha ? '' : current) ||
            fallbackInPage ||
            page.commits.find((commit) => commit.sha === page.head)?.sha ||
            page.commits[0]?.sha ||
            '',
        )
        if (direction === 'replace' && !destinationTarget && !restored) {
          if (anchor && !anchor.sha) {
            scrollOffset.current = null
            setScrollTarget('*')
          } else {
            const destination =
              !anchorExcluded && located && page.commits.some((commit) => commit.sha === located)
                ? located
                : fallbackInPage ||
                  page.commits.find((commit) => commit.sha === page.head)?.sha ||
                  page.commits[0]?.sha
            if (destination) {
              scrollOffset.current =
                initialHeadTarget && destination === initialHeadTarget
                  ? 0
                  : anchor && !anchorExcluded && !anchor.center
                    ? anchor.offset
                    : null
              setScrollTarget(destination)
            }
          }
        }
        if (page.branch) setReturnBranch((current) => current || page.branch)
      } catch (error) {
        if (version !== generation.current || errorCode(error) === 'git.readCancelled') return
        if (errorCode(error) === 'git.graphChanged') {
          loadedQuery.current = ''
          if (!attempt) {
            const top = table.current?.scrollTop ?? 0
            const position = graphViewportPosition(rows, top, ROW_HEIGHT, leadingRows)
            await load(
              offset,
              'replace',
              locationIntent || scrollToStart
                ? undefined
                : (anchor ??
                    (position.row
                      ? { sha: position.row.commit.sha, offset: position.offset }
                      : undefined)),
              undefined,
              1,
              scrollToStart,
              filterTransition,
              locationIntent,
              scrollToEnd,
            )
            return
          }
          if (useGit.getState().busy) {
            pendingReadRecovery.current = true
            if (filterTransition) pendingFilterRecovery.current = root
            return
          }
        }
        if (locationIntent && pendingLocationIntent.current === locationIntent)
          pendingLocationIntent.current = null
        if (errorCode(error) !== 'git.readCancelled') logGitError(error, root, t('git.graph.title'))
        setError(errorText(error))
      } finally {
        if (version === generation.current) {
          pageReadPending.current = false
          setLoading(false)
          if (filterTransition && !pendingReadRecovery.current) setFilterLoading(false)
          if (!pendingReadRecovery.current) setOrderLoading(false)
          if (!pageResolved && scrollToStartGeneration.current === version)
            scrollToStartGeneration.current = null
          if (!pageResolved && scrollToEndGeneration.current === version)
            scrollToEndGeneration.current = null
        }
      }
    },
    [
      root,
      scope,
      branch,
      remoteSource,
      remote,
      remoteMode,
      tagMode,
      ascending,
      search,
      pageSize,
      codeView,
      pageMatches,
      pages,
      info,
      suspended,
      querySignature,
      workingCommit,
    ],
  )
  useEffect(() => {
    if (!busy && pendingReadRecovery.current && !suspended) {
      pendingReadRecovery.current = false
      setReload((value) => value + 1)
    }
  }, [busy, suspended])
  const syncViewport = (node: HTMLElement) => {
    const { scrollTop: top, clientHeight: height } = node
    setViewport((current) =>
      current.top === top && current.height === height ? current : { top, height },
    )
  }
  const moveViewport = (top: number, smooth: boolean) => {
    const node = table.current
    if (!node) return
    const animate =
      smooth &&
      typeof node.scrollTo === 'function' &&
      document.documentElement.dataset.reduceMotion !== 'true' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    programmaticScroll.current = true
    if (animate) node.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    else node.scrollTop = Math.max(0, top)
    syncViewport(node)
  }
  const codeOffset = useRef(0)
  useLayoutEffect(() => {
    const previous = codeOffset.current
    codeOffset.current = codeView ? firstOffset : 0
    if (codeView && previous !== firstOffset) {
      // Read the old top before the browser clamps a short final page.
      moveViewport(actualTop + (previous - firstOffset) * ROW_HEIGHT, false)
    }
  }, [codeView, firstOffset, actualTop, ROW_HEIGHT])
  useLayoutEffect(() => {
    const pending = pendingPageShift.current
    if (pending) {
      pendingPageShift.current = null
      if (pending.generation === generation.current && table.current) {
        const node = table.current
        programmaticScroll.current = true
        node.scrollTop = Math.max(0, node.scrollTop + pending.rows * ROW_HEIGHT)
        const top = node.scrollTop
        const position = graphViewportPosition(rows, top, ROW_HEIGHT, leadingRows)
        stateRef.current.offset =
          (pages[0]?.offset ?? 0) + Math.floor(position.index / pageSize) * pageSize
        stateRef.current.anchor = position.row?.commit.sha
        stateRef.current.scrollOffset = position.offset
        syncViewport(node)
      }
    }
  }, [pages, ROW_HEIGHT, leadingRows, pageSize, rows])
  useLayoutEffect(() => {
    if (scrollToEndGeneration.current === generation.current && table.current) {
      scrollToEndGeneration.current = null
      scrollOffset.current = null
      setScrollTarget('')
      moveViewport(Math.max(0, table.current.scrollHeight - table.current.clientHeight), true)
      return
    }
    if (scrollToStartGeneration.current === generation.current && table.current) {
      scrollToStartGeneration.current = null
      scrollOffset.current = null
      setScrollTarget('')
      moveViewport(0, true)
      return
    }
    if (!table.current) return
    if (!scrollTarget) {
      syncViewport(table.current)
      return
    }
    // The working marker is displayed independently of commits, even without a HEAD route.
    if (scrollTarget === '*' && renderWorking) {
      moveViewport(markerIndex * ROW_HEIGHT, true)
      setScrollTarget('')
      scrollOffset.current = null
      return
    }
    const index = rows.findIndex((row) => row.commit.sha === scrollTarget)
    if (index >= 0) {
      moveViewport(
        (index + leadingRows) * ROW_HEIGHT +
          (scrollOffset.current ?? -table.current.clientHeight / 2),
        scrollOffset.current === null,
      )
      setScrollTarget('')
      scrollOffset.current = null
    }
  }, [pages, scrollTarget, ROW_HEIGHT, leadingRows, renderWorking, markerIndex])
  const returnToHistoryStart = () => {
    if (codeActive) {
      moveViewport(0, true)
      return
    }
    const cancelScopeLocation = Boolean(pendingLocationIntent.current)
    pendingLocationIntent.current = null
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
    resolvedQuery.current = null
    scrollToStartGeneration.current = null
    if (cancelScopeLocation) {
      generation.current++
      if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
      pageReadPending.current = false
      setLoading(false)
      setFilterLoading(false)
      setOrderLoading(false)
      void load(0, 'replace', undefined, undefined, 0, true)
      return
    }
    // Offset zero may still describe the previous search while a new anchor is pending.
    if (
      pages[0]?.offset === 0 &&
      pageMatches &&
      !pageReadPending.current &&
      pendingQueryTimer.current === undefined
    ) {
      moveViewport(0, true)
      return
    }
    window.clearTimeout(pendingQueryTimer.current)
    pendingQueryTimer.current = undefined
    restoredNavigation.current = undefined
    if (pendingFilterRecovery.current === root) pendingFilterRecovery.current = null
    void load(0, 'replace', undefined, undefined, 0, true, Boolean(filterLoading))
  }
  const scrollToHistoryBottom = () => {
    pendingLocationIntent.current = null
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
    resolvedQuery.current = null
    void load(0, 'replace', undefined, undefined, 0, false, false, undefined, true)
  }
  const priorQuery = useRef<{
    root: string
    filterSignature: string
    search: string
    epoch: number
    reload: number
    ascending: boolean
  } | null>(null)
  const restoredJumpRoot = useRef('')
  useEffect(() => {
    if (suspended) return
    loadedQuery.current = ''
    if (codeView) {
      // Code results own the viewport only until dismissal. Never persist a code
      // page as a regular history handoff, nor extend it through wheel scrolling.
      presentedSignature.current = ''
      restoredNavigation.current = undefined
      pageReadPending.current = false
      pendingReadRecovery.current = false
      setPages([])
      setFilterLoading(false)
      setOrderLoading(false)
      setLoading(false)
      setError('')
      return
    }
    const signature = JSON.stringify([
      root,
      scope,
      branch,
      remoteSource,
      remoteMode,
      tagMode,
      ascending,
      search,
    ])
    const filterSignature = JSON.stringify([
      scope,
      branch,
      remoteSource,
      remoteMode,
      tagMode,
      search,
    ])
    if (signature !== restoredSignature.current) restoredNavigation.current = undefined
    const prefetched =
      resolvedQuery.current?.signature === querySignature ? resolvedQuery.current.page : undefined
    resolvedQuery.current = null
    const prior = priorQuery.current
    const locationIntent = pendingLocationIntent.current
    const orderChanged = Boolean(prior && prior.ascending !== ascending)
    const sameRoot = prior?.root === root
    const filterChanged =
      Boolean(sameRoot && prior?.filterSignature !== filterSignature) &&
      !orderChanged &&
      !gitGraphJumpTargets.has(root)
    const resumedFilterTransition = pendingFilterRecovery.current === root
    if (pendingFilterRecovery.current && !resumedFilterTransition)
      pendingFilterRecovery.current = null
    const filterTransition = filterChanged || resumedFilterTransition || Boolean(locationIntent)
    const preserve = Boolean(sameRoot) && !orderChanged && !search.trim()
    priorQuery.current = { root, filterSignature, search, epoch, reload, ascending }
    setFilterLoading(filterTransition && (prior?.search !== search ? 'search' : 'filter'))
    const top = table.current?.scrollTop ?? 0
    const position = graphViewportPosition(rows, top, ROW_HEIGHT, leadingRows)
    const row = position.row
    const selectedIndex =
      selected && selected !== '*' ? rows.findIndex((item) => item.commit.sha === selected) : -1
    const selectedTop = (selectedIndex + leadingRows) * ROW_HEIGHT
    const selectedVisible =
      selectedIndex >= 0 &&
      selectedTop + ROW_HEIGHT > top &&
      selectedTop < top + (table.current?.clientHeight ?? viewport.height)
    const selectedAnchor =
      selected && selected !== '*'
        ? selectedVisible
          ? { sha: selected, offset: top - selectedTop }
          : { sha: selected, offset: 0, center: true }
        : undefined
    const preserveLocation = filterTransition || orderChanged
    const workingAnchor =
      renderWorking &&
      !searching &&
      (selected === '*' || Math.floor(top / ROW_HEIGHT) === markerIndex)
        ? { offset: 0 }
        : undefined
    const viewportAnchor = row ? { sha: row.commit.sha, offset: position.offset } : undefined
    const anchor = locationIntent
      ? undefined
      : orderChanged
        ? (selectedAnchor ?? workingAnchor ?? viewportAnchor)
        : preserveLocation && selectedAnchor
          ? selectedAnchor
          : (preserveLocation || preserve) && viewportAnchor
            ? viewportAnchor
            : undefined
    if (filterTransition) scrollOffset.current = null
    pendingQueryTimer.current = window.setTimeout(
      () => {
        pendingQueryTimer.current = undefined
        if (resumedFilterTransition) pendingFilterRecovery.current = null
        void load(
          locationIntent || orderChanged
            ? 0
            : (prefetched?.offset ?? restoredNavigation.current?.offset ?? 0),
          'replace',
          anchor,
          prefetched,
          0,
          false,
          filterTransition,
          locationIntent ?? undefined,
        )
      },
      search ? 250 : 0,
    )
    return () => {
      window.clearTimeout(pendingQueryTimer.current)
      pendingQueryTimer.current = undefined
      generation.current++
      pendingPageShift.current = null
      scrollToStartGeneration.current = null
      if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
    }
    // Pages are owned by this query; loading a page must not start a new query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    root,
    scope,
    branch,
    remoteSource,
    remoteMode,
    tagMode,
    ascending,
    search,
    reload,
    epoch,
    suspended,
    codeView,
  ])
  useEffect(
    () => () => {
      if (useWorkspace.getState().roots.some((item) => item.id === root)) {
        navigation.set(root, stateRef.current)
        const last = handoffState.current
        const page =
          last.pages.find((page) =>
            page.commits.some((commit) => commit.sha === stateRef.current.anchor),
          ) ?? last.pages[0]
        if (page) retainGitGraph(root, last.signature, page)
      } else navigation.delete(root)
      cancelMessageCopy()
      generation.current++
      pendingPageShift.current = null
      scrollToStartGeneration.current = null
      if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
    },
    [root, cancelMessageCopy],
  )
  useEffect(() => {
    const jump = (event: Event) => {
      const target = (
        event as CustomEvent<{
          root: string
          sha: string
          preview?: boolean
          ref?: GitJumpRef
          fresh?: boolean
        }>
      ).detail
      if (target.root !== root) return
      if (codeActive) {
        if (target.preview) return
        if (filtersLocked) {
          if (pages.some((page) => page.commits.some((commit) => commit.sha === target.sha))) {
            setSelected(target.sha)
            setScrollTarget(target.sha)
          } else showUnlockHint()
          gitGraphJumpTargets.delete(root)
          gitGraphJumpRefs.delete(root)
          gitGraphFollowTargets.delete(root)
          return
        }
        code.change(null)
      }
      if (!target.preview) pendingLocationIntent.current = null
      scrollToStartGeneration.current = null
      if (target.sha === '*') {
        if (knownClean || (filtersLocked && search.trim())) {
          if (!knownClean) showUnlockHint()
          gitGraphJumpTargets.delete(root)
          gitGraphJumpRefs.delete(root)
          gitGraphFollowTargets.delete(root)
          return
        }
        if (search) {
          setSearch('')
          return
        }
      }
      const ref = target.ref ?? (!target.preview ? gitGraphJumpRefs.get(root) : undefined)
      const refAllowed =
        filtersLocked ||
        !ref ||
        gitJumpReferenceAllowed(
          {
            scope,
            branch,
            remoteSource: source,
            remoteMode,
            tagMode,
            search: search.trim(),
            currentBranch: metadata?.branch ?? '',
          },
          ref,
          target.sha,
          pages.flatMap((page) => page.refs),
          sources.length ? sources : undefined,
        )
      if (target.fresh) {
        generation.current++
        if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
        pageReadPending.current = false
        setLoading(false)
        scrollOffset.current = gitGraphFollowTargets.get(root) === target.sha ? 0 : null
        setReload((value) => value + 1)
        return
      }
      const resident =
        !suspended &&
        presentedSignature.current === signature &&
        (target.sha === '*'
          ? renderWorking
          : pages.some((page) => page.commits.some((commit) => commit.sha === target.sha)) &&
            refAllowed)
      if (target.preview && (!resident || loadedQuery.current !== querySignature)) return
      if (resident) {
        if (!target.preview && loadedQuery.current !== querySignature) {
          generation.current++
          if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
          setLoading(false)
          pageReadPending.current = false
          scrollOffset.current = null
          setReload((value) => value + 1)
          return
        }
        setSelected(target.sha)
        stateRef.current.selected = target.sha
        generation.current++
        if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
        setLoading(false)
        pageReadPending.current = false
        gitGraphJumpTargets.delete(root)
        gitGraphJumpRefs.delete(root)
        gitGraphFollowTargets.delete(root)
        scrollOffset.current = null
        setScrollTarget(target.sha)
        return
      }
      // Non-resident targets become selected only after the locator confirms the SHA.
      setReload((value) => value + 1)
    }
    const preview = (event: Event) => {
      const target = (event as CustomEvent<{ root: string; name: string; kind: string }>).detail
      if (target.root !== root) return
      const ref = pages
        .flatMap((page) => page.refs)
        .find((ref) => ref.name === target.name && ref.kind === target.kind)
      if (ref)
        jump(new CustomEvent('git:graph-jump', { detail: { root, sha: ref.sha, preview: true } }))
    }
    window.addEventListener('git:graph-jump', jump)
    window.addEventListener('git:graph-preview', preview)
    if (restoredJumpRoot.current !== root) {
      restoredJumpRoot.current = root
      const pending = gitGraphJumpTargets.get(root)
      if (
        pending &&
        (pending === '*' || gitGraphJumpRefs.has(root) || gitGraphFollowTargets.has(root))
      )
        jump(new CustomEvent('git:graph-jump', { detail: { root, sha: pending } }))
    }
    return () => {
      window.removeEventListener('git:graph-jump', jump)
      window.removeEventListener('git:graph-preview', preview)
    }
  }, [
    root,
    pages,
    loading,
    suspended,
    querySignature,
    refs,
    sources,
    rememberView,
    knownClean,
    renderWorking,
    filtersLocked,
    codeActive,
  ])
  useEffect(() => {
    const release = onMemoryReclaim(() => {
      code.reset()
      clearGitGraphHandoffs()
      handoffState.current = { signature: '', pages: [] }
      resolvedQuery.current = null
      presentedSignature.current = ''
      generation.current++
      filesVersion.current++
      cancelMessageCopy()
      if (queryId.current) void api.gitCancelRead(queryId.current).catch(() => {})
      if (filesId.current) void api.gitCancelRead(filesId.current).catch(() => {})
      setSuspended(document.visibilityState === 'hidden' || !document.hasFocus())
      setPages([])
      setExtraRefs(null)
      setMenu(null)
      setInfo(null)
      setDetail(null)
      setFiles([])
      setFilesKey('')
      setPatch('')
      setDiffKey('')
      setFilePageAction(null)
      setLoading(false)
      if (document.hasFocus()) setReload((value) => value + 1)
    })
    const wake = () => {
      if (document.visibilityState !== 'hidden') setSuspended(false)
    }
    wake()
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pointerdown', wake, true)
    return () => {
      release()
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('pointerdown', wake, true)
    }
  }, [root, cancelMessageCopy, code.reset])
  useLayoutEffect(() => {
    const node = table.current
    if (!node) return
    // The grid resolves ch and fr tracks. Measure once on entering auto mode,
    // then reuse the viewport observer; scrolling and manual drags need no reads.
    const cells = automaticColumns ? Array.from(header.current?.children ?? []) : []
    const widths = cells.map((cell) => cell.getBoundingClientRect().width)
    const publish = () => {
      if (widths.length) setMeasuredWidths(widths.every((width) => width > 0) ? [...widths] : null)
    }
    publish()
    const observer = createLayoutObserver((entries) => {
      let changed = false
      for (const entry of entries) {
        if (entry.target === node) {
          syncViewport(node)
          continue
        }
        const index = cells.indexOf(entry.target)
        const width =
          entry.borderBoxSize?.[0]?.inlineSize ?? entry.target.getBoundingClientRect().width
        if (index >= 0 && widths[index] !== width) {
          widths[index] = width
          changed = true
        }
      }
      if (changed) publish()
    })
    observer.observe(node)
    for (const cell of cells) observer.observe(cell, { box: 'border-box' })
    return () => observer.disconnect()
  }, [automaticColumns, validRoot])
  useEffect(() => {
    if (suspended || !selected || selected === '*') {
      setDetail(null)
      return
    }
    let alive = true
    const id = `detail:${crypto.randomUUID()}`
    setDetail((current) =>
      current?.root === root && current.data.sha === selected ? current : null,
    )
    void api
      .gitGraphDetail(root, id, selected, true)
      .then((detail) => {
        if (!alive) return
        setDetail({ root, snapshot, data: detail })
        setParentSelection((current) => {
          const currentParent = current.sha === selected ? current.parent : null
          return {
            sha: selected,
            parent: detail.parents.includes(currentParent ?? '')
              ? currentParent
              : (detail.parents[0] ?? null),
          }
        })
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled')
          reportGitError(error, root, t('git.graph.title'))
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, selected, snapshot, suspended])
  const loadFiles = useCallback(
    async (append = false) => {
      if (!selectedFilesKey || selected === '*' || !selectedSha || suspended) return
      const version = ++filesVersion.current
      if (filesId.current) void api.gitCancelRead(filesId.current).catch(() => {})
      const id = `files:${crypto.randomUUID()}`
      filesId.current = id
      setFilePageAction('loading')
      const offset = append ? filesOffset.current : 0
      const requestKey = selectedFilesKey
      try {
        const page = await api.gitGraphFiles(
          root,
          id,
          selectedSha,
          selectedParent,
          offset,
          pageSize,
        )
        if (version !== filesVersion.current) return
        filesOffset.current = offset + page.files.length
        setFiles((current) =>
          append
            ? [...current, ...page.files].slice(-pageSize * budget.gitGraphPages())
            : page.files,
        )
        setFilesKey(requestKey)
        setFilePageAction(page.hasMore ? 'more' : null)
        setFile((current) =>
          append ? current || (page.files[0]?.path ?? '') : (page.files[0]?.path ?? ''),
        )
      } catch (error) {
        if (version === filesVersion.current) {
          // Keep prior pages, selection and offset intact for an exact retry.
          setFilesKey(requestKey)
          setFilePageAction('retry')
          if (errorCode(error) !== 'git.readCancelled')
            reportGitError(error, root, t('git.graph.title'))
        }
      } finally {
        if (filesId.current === id) filesId.current = ''
      }
    },
    [root, selected, selectedSha, selectedParent, selectedFilesKey, pageSize, suspended, t],
  )
  useEffect(() => {
    if (selected !== '*') return
    const workingFiles =
      !suspended && status
        ? workingTreeFiles(status.staged, status.changes, status.untracked, status.conflicts)
        : []
    setFiles(workingFiles)
    setFilesKey('*')
    setFile((current) =>
      workingFiles.some((item) => item.path === current) ? current : (workingFiles[0]?.path ?? ''),
    )
    setFilePageAction(null)
    filesOffset.current = 0
  }, [selected, suspended, status])
  useEffect(() => {
    if (selected === '*') return
    setFiles([])
    setFilesKey('')
    setFile('')
    setFilePageAction(null)
    filesOffset.current = 0
    void loadFiles()
    return () => {
      filesVersion.current++
      if (filesId.current) void api.gitCancelRead(filesId.current).catch(() => {})
    }
  }, [loadFiles, selected])
  useEffect(() => {
    setPatch('')
    setDiffError('')
    setDiffKey('')
    if (suspended || !visibleFile || !selected || image) return
    let alive = true
    const id = `diff:${crypto.randomUUID()}`
    const read =
      selected === '*'
        ? api.gitDiffFull(root, visibleFile, false, true, true, id, whitespace.enabled)
        : api.gitGraphDiff(root, id, selected, selectedParent, visibleFile, whitespace.enabled)
    void read
      .then((diff) => {
        if (alive) {
          setPatch(diff.patch)
          setDiffKey(selectedDiffKey)
          if (diff.truncated) setDiffError(t('diff.previewTooLarge'))
          else if (diff.binary) setDiffError(t('diff.binary'))
        }
      })
      .catch((error) => {
        if (alive) {
          setDiffKey(selectedDiffKey)
          setDiffError(
            errorCode(error) === 'git.readCancelled'
              ? t('error.git.readCancelled')
              : errorText(error) || t('error.git.readFailed'),
          )
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [
    root,
    selected,
    selectedParent,
    visibleFile,
    selectedDiffKey,
    epoch,
    suspended,
    whitespace.enabled,
  ])
  const openAction = (commit: GitGraphCommit, action: GitHistoryDialog['action']) => {
    if (!metadata || busy) return
    if (metadata.branch && action !== 'return') setReturnBranch(metadata.branch)
    if (action === 'tag') {
      setTagsDialog({ browse: false, target: commit.sha })
      setMenu(null)
      return
    }
    const ref =
      refs.get(commit.sha)?.find((ref) => ref.kind === 'local') ??
      refs.get(commit.sha)?.find((ref) => ref.kind === 'remote')
    setDialog({
      root,
      commit,
      action,
      head: info!.head,
      branch: action === 'return' ? returnBranch : metadata.branch || status?.branch || '',
      initialName:
        action === 'checkout-as' && ref
          ? ref.kind === 'remote'
            ? ref.name.slice(ref.name.indexOf('/') + 1)
            : ref.name
          : '',
      source:
        (action === 'checkout-as' || action === 'checkout') &&
        ref &&
        (ref.kind === 'local' || ref.kind === 'remote')
          ? { name: ref.name, kind: ref.kind }
          : undefined,
    })
    setMenu(null)
  }
  const date = (time: number) => absoluteTime(time, currentLocale())
  const shortDate = (time: number) => {
    const day = gitCommitDay(time)
    return day
      ? t(`git.graph.${day}`, {
          time: formatTime(new Date(time * 1000), currentLocale()),
        })
      : date(time)
  }
  const remoteBrowser = useOpenRemote(root)
  const projectTool = async (action: 'folder' | 'terminal') => {
    try {
      if (action === 'folder') await api.projectOpenDirectory(root)
      else await api.gitOpenTerminal(root)
    } catch (error) {
      reportGitError(error, root, t('git.graph.title'))
    }
  }
  const resetPrimary = async () => {
    await useGit.getState().resetAll(root)
  }
  const rememberSearch = (value: string) => {
    const state = useSettings.getState()
    const next = normalizeRecentSearches([value, ...state.gitRecentSearches])
    if (JSON.stringify(next) !== JSON.stringify(state.gitRecentSearches))
      void state.patch({ gitRecentSearches: next })
  }
  const beginLocationIntent = (intent: GitGraphLocationIntent) => {
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
    resolvedQuery.current = null
    pendingLocationIntent.current = intent
    // Reselecting a scope or leaving a pending code search may keep every filter unchanged.
    setReload((revision) => revision + 1)
  }
  const changeSearch = (value: string) => {
    pendingLocationIntent.current = null
    gitGraphJumpTargets.delete(root)
    gitGraphJumpRefs.delete(root)
    gitGraphFollowTargets.delete(root)
    // Keep the selected SHA as the query anchor; the working row is not searchable.
    if (value.trim()) setSelected((current) => (current === '*' ? '' : current))
    setSearch(value)
  }
  const clearSearchAndLocateHead = () => {
    rememberSearch(search)
    beginLocationIntent({
      kind: 'head',
      ref: { name: metadata?.branch || info?.branch || 'HEAD', kind: 'local' },
      expandScope: true,
    })
    setSelected('')
    setSearch('')
  }
  const locateSearchResult = (sha: string) => {
    if (filtersLocked) {
      jumpToGitCommit(root, sha)
      return
    }
    if (codeMode) code.change(null)
    else rememberSearch(search)
    beginLocationIntent({ kind: 'commit', sha })
    setSelected('')
    setSearch('')
  }
  const canSubmitCode = Boolean(code.draft?.trim() && !code.results?.loading && !filtersLocked)
  const submitCodeSearch = async () => {
    if (!canSubmitCode) return
    searchInput.current?.focus({ preventScroll: true })
    changeSearch('')
    if (!(await code.run('start'))) return
    setSelected('')
    setMultiSelected([])
    setScrollTarget('')
    codeOffset.current = 0
    moveViewport(0, false)
  }
  const formatCommitInfo = (items: GitGraphCommit[]) =>
    items
      .map((commit) =>
        [commit.subject, commit.sha, `${commit.author} <${commit.email}>`, date(commit.time)].join(
          '\n',
        ),
      )
      .join('\n\n')
  const copyText = (text: string, label?: string) => {
    cancelMessageCopy()
    return copyGitText(text, label)
  }
  const copyCommitInfo = (items: GitGraphCommit[]) =>
    void copyText(formatCommitInfo(items), t('git.graph.copy'))
  const copySelectedRows = (event: React.ClipboardEvent | React.KeyboardEvent) => {
    if (event.defaultPrevented || document.getSelection()?.isCollapsed === false) return
    const target = event.target as HTMLElement
    if (
      target.isContentEditable ||
      target.closest('input,textarea,select,button,[contenteditable]')
    )
      return
    if ('key' in event) {
      const mac = navigator.platform.includes('Mac')
      if (
        event.key.toLowerCase() !== 'c' ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey !== mac ||
        event.ctrlKey === mac ||
        isCompositionKey(event.nativeEvent)
      )
        return
    }
    const items = rows.filter((row) => selectedIds.has(row.commit.sha)).map((row) => row.commit)
    if (!items.length) return
    event.preventDefault()
    if ('clipboardData' in event && event.clipboardData) {
      cancelMessageCopy()
      event.clipboardData.setData('text/plain', formatCommitInfo(items))
    } else copyCommitInfo(items)
  }
  const copyMessage = async (commit: GitGraphCommit) => {
    cancelMessageCopy()
    const id = `copy-message:${crypto.randomUUID()}`
    copyId.current = id
    const label = t('git.graph.copyMessage')
    try {
      await copyGitText(
        api.gitRebaseMessage(root, id, commit.sha),
        label,
        () => copyId.current === id,
      )
    } catch (error) {
      if (copyId.current === id) reportGitError(error, root, label)
    } finally {
      if (copyId.current === id) copyId.current = ''
    }
  }
  const scopedCommits = menu
    ? multiSelected.includes(menu.commit.sha)
      ? multiSelected
      : [menu.commit.sha]
    : []
  const aiScope: AiScope =
    scopedCommits.length > 1
      ? {
          kind: 'selection',
          items: scopedCommits.map((sha) => ({
            kind: 'commit',
            revision: sha,
            parent: sha === selected ? (selectedParent ?? '') : '',
          })),
        }
      : {
          kind: 'commit',
          revision: menu?.commit.sha ?? '',
          parent: menu?.commit.sha === selected ? (selectedParent ?? '') : '',
        }
  const aiMenu: MenuItem[] =
    aiEnabled && menu && menu.commit.sha !== '*'
      ? [
          {
            label: aiSummary,
            tone: 'ai',
            icon: 'sparkle',
            onClick: () => reviewAi(root, aiScope, aiSummary),
          },
          {
            label: aiLabel(currentLocale(), 'AI 检查'),
            tone: 'ai',
            icon: 'sparkle',
            onClick: () => checkAi(root, aiScope, aiLabel(currentLocale(), 'AI 检查')),
          },
          {
            label: aiLabel(currentLocale(), '加入会话'),
            tone: 'ai',
            icon: 'sparkle',
            onClick: () =>
              attachAi(root, aiScope, scopedCommits.map((sha) => sha.slice(0, 8)).join(', ')),
          },
        ]
      : []
  const menuItems: MenuItem[] = menu
    ? scopedCommits.length > 1
      ? scopedCommits.length === 2
        ? [
            {
              label: t('git.compare.selected'),
              onClick: () =>
                comparison.open(
                  { kind: 'commit', name: scopedCommits[0] },
                  { kind: 'commit', name: scopedCommits[1] },
                ),
            },
            ...aiMenu,
          ]
        : aiMenu
      : [
          ...aiMenu,
          ...(aiMenu.length ? [{ type: 'separator' as const }] : []),
          comparison.item({ kind: 'commit', name: menu.commit.sha }),
          ...archive.items(menu.commit.sha),
          {
            label: t('git.graph.checkout'),
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'checkout'),
          },
          {
            label: t('git.checkoutAs'),
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'checkout-as'),
          },
          {
            label: t('git.graph.merge'),
            tone: 'accent',
            disabled: Boolean(busy) || !metadata?.branch,
            onClick: () => openAction(menu.commit, 'merge'),
          },
          {
            label: t('git.graph.rebase'),
            tone: 'accent',
            disabled: Boolean(busy) || !metadata?.branch,
            onClick: () => openAction(menu.commit, 'rebase'),
          },
          {
            label: t('git.graph.interactive'),
            tone: 'warning',
            disabled: Boolean(busy) || !metadata?.branch,
            onClick: () => openAction(menu.commit, 'interactive'),
          },
          { type: 'separator' },
          {
            label: t('git.graph.tag'),
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'tag'),
          },
          {
            label: t('git.graph.branch'),
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'branch'),
          },
          {
            label: t('git.graph.reset'),
            danger: true,
            disabled: Boolean(busy) || !metadata?.branch,
            onClick: () => openAction(menu.commit, 'reset'),
          },
          {
            label: t('git.graph.revert'),
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'revert'),
          },
          {
            label: t('git.graph.pick'),
            tone: 'success',
            disabled: Boolean(busy),
            onClick: () => openAction(menu.commit, 'cherry-pick'),
          },
          ...(status?.operation
            ? [
                { type: 'separator' } as MenuItem,
                {
                  label: t('git.menu.continue'),
                  disabled: Boolean(busy),
                  onClick: () =>
                    void useGit.getState().continueOperation(root, status.pendingMessage),
                },
                {
                  label: t('git.menu.abort'),
                  danger: true,
                  disabled: Boolean(busy),
                  onClick: () => void useGit.getState().abortOperation(root),
                },
              ]
            : []),
          { type: 'separator' },
          {
            label: t('git.graph.copy'),
            onClick: () => copyCommitInfo([menu.commit]),
          },
          {
            label: t('git.graph.copyShownLabels'),
            disabled: !menu.shownLabels.length,
            onClick: () =>
              void copyText(menu.shownLabels.join(' '), t('git.graph.copyShownLabels')),
          },
          { label: t('git.graph.copyMessage'), onClick: () => void copyMessage(menu.commit) },
          {
            label: t('git.graph.copySha'),
            onClick: () => void copyText(menu.commit.sha, t('git.graph.copySha')),
          },
          {
            label: t('git.graph.copyCommitId'),
            onClick: () => void copyText(menu.commit.sha.slice(0, 8), t('git.graph.copyCommitId')),
          },
        ]
    : []
  const start = Math.max(0, Math.floor(viewport.top / ROW_HEIGHT) - 12),
    end = Math.min(rows.length, Math.ceil((viewport.top + viewport.height) / ROW_HEIGHT) + 12)
  const visibleRows = useMemo(() => rows.slice(start, end), [rows, start, end])
  const layoutLeadingRows = Number(!displayedAscending && layout[0]?.commit.sha === '*')
  const graphVisibleStart = start + layoutLeadingRows
  const graphVisibleEnd =
    end + layoutLeadingRows + Number(displayedAscending && renderWorking && end === rows.length)
  const graphWidth = graphColumnWidthForLanes(Math.max(1, ...rows.map((row) => row.width)))
  const autoTracks = `${graphWidth}px minmax(260px,1fr) 90px 180px`
  const columns = columnWidths
    ? columnWidths
        .map((width, index) => (index === 4 ? `minmax(${width}px,1fr)` : `${width}px`))
        .join(' ')
    : `${autoTracks} 26ch`
  // ch depends on the row font. Use the header’s measurement for every automatic row.
  const autoDateWidth = automaticColumns ? measuredWidths?.[4] : undefined
  const rowColumns = autoDateWidth ? `${autoTracks} ${autoDateWidth}px` : columns
  const liveWidths = columnWidths ?? measuredWidths
  const separatorValues = useMemo(() => {
    if (!liveWidths) return []
    // Metadata columns trade space. Ask the keyboard resize policy for both
    // extrema; an automatic width may itself exceed the manual resize cap.
    const { maxWidth } = gitGraphColumnBounds
    return liveWidths.slice(0, -1).map((width, index) => ({
      'aria-valuenow': width,
      'aria-valuemin': Math.min(width, resizeGitGraphColumn(liveWidths, index, -maxWidth)[index]),
      'aria-valuemax': Math.max(width, resizeGitGraphColumn(liveWidths, index, maxWidth)[index]),
    }))
  }, [liveWidths])
  const resizeColumn = (index: number, delta: number) =>
    setColumnWidths((current) => {
      const widths =
        current ??
        Array.from(header.current?.children ?? []).map((cell) => cell.getBoundingClientRect().width)
      return resizeGitGraphColumn(widths, index, delta)
    })
  const setHistoryOrder = (oldestFirst: boolean) => {
    if (oldestFirst === ascending) return
    // A pending explicit jump outranks the viewport anchor after the ordering changes.
    setOrderLoading(true)
    setAscending(oldestFirst)
    rememberView({ ascending: oldestFirst })
  }

  const closeDialog = useCallback(() => setDialog(null), [])
  if (!validRoot) return null
  const searchLoading = codeMode ? code.results?.loading === 'start' : filterLoading === 'search'
  const spinner =
    searchLoading || filterLoading ? (
      <span
        role="status"
        aria-live="polite"
        aria-label={t('git.graph.loading')}
        data-git-graph-filter-loading
        data-tip={t('git.graph.loading')}
        title={t('git.graph.loading')}
        className="flex h-7 shrink-0 items-center text-accent"
      >
        <span
          aria-hidden="true"
          data-git-graph-filter-spinner
          className="git-graph-filter-spinner"
        />
        <span className="sr-only">{t('git.graph.loading')}</span>
      </span>
    ) : null
  const marker = renderWorking ? (
    <div
      className={`grid h-7 cursor-pointer items-center text-xs ${selected === '*' ? 'bg-row-selected' : 'hover:bg-hover'}`}
      style={{ gridTemplateColumns: rowColumns, height: ROW_HEIGHT }}
      onClick={() => {
        setMultiSelected([])
        setSelected('*')
      }}
    >
      <GraphCell />
      <span className="font-semibold">{workingCommit.subject}</span>
    </div>
  ) : null

  return (
    <div ref={container} className="absolute inset-0 flex min-h-0 flex-col bg-bg" data-git-graph>
      {!hideToolbar && (
        <div className="flex h-14 shrink-0 items-center overflow-x-auto gap-1 border-b border-line-soft bg-panel px-1">
          {[
            {
              label: t('git.graph.commitLabel'),
              icon: 'sidebar-left' as const,
              disabled: false,
              run: () => {
                useWorkspace.getState().setActiveRoot(root)
                useUi.getState().setActivityView('git')
                useSettings.getState().patch({ sidebarVisible: !commitOpen })
              },
            },
            {
              label: t('git.graph.pullLabel'),
              icon: 'git-pull' as const,
              disabled: Boolean(busy || status?.operation),
              run: () => void useGit.getState().pull(root),
            },
            {
              label: t('git.graph.pushLabel'),
              icon: 'git-push' as const,
              disabled: !gitActionEnabled('push', status, busy, hasWorking),
              run: () => setRepositoryDialog('push'),
            },
            {
              label: t('git.graph.fetchLabel'),
              icon: 'git-fetch' as const,
              disabled: Boolean(busy),
              run: () => void useGit.getState().fetch(root),
            },
            {
              label: t('git.graph.branchLabel'),
              icon: 'git' as const,
              disabled: !gitActionEnabled('branch', status, busy, hasWorking),
              run: () => setRepositoryDialog('branches'),
            },
            {
              label: t('git.graph.stashLabel'),
              icon: 'git-stash' as const,
              disabled: !gitActionEnabled('stash', status, busy, hasWorking),
              run: () =>
                setWorkflowDialog({ kind: 'stash', root, current: metadata?.branch ?? '' }),
            },
            {
              label: t('git.graph.resetLabel'),
              icon: 'rotate-ccw' as const,
              disabled: Boolean(busy || !metadata?.head),
              run: () => void resetPrimary(),
            },
            {
              label: t('git.graph.refreshLabel'),
              icon: 'refresh' as const,
              disabled: loading,
              run: () => {
                setReload((value) => value + 1)
                void useGit.getState().refresh(root, true)
              },
            },
            {
              label: t('git.graph.tagLabel'),
              icon: 'git-tag' as const,
              disabled: Boolean(busy || !metadata?.head),
              run: () => setTagsDialog({ browse: false }),
            },
          ].map((action, index) => (
            <button
              key={action.label}
              className={`flex h-11 min-w-12 shrink-0 flex-col items-center justify-center gap-1 rounded px-1 hover:bg-hover hover:text-fg disabled:opacity-40 ${index === 1 || index === 4 ? 'ml-4' : ''} ${index === 0 && commitOpen ? 'bg-row-selected text-fg' : 'text-muted'}`}
              aria-pressed={index === 0 ? commitOpen : undefined}
              aria-label={action.label}
              data-tip={action.label}
              disabled={action.disabled}
              onClick={action.run}
            >
              <Icon name={action.icon} size={22} />
              <span className="text-2xs leading-none">{action.label}</span>
            </button>
          ))}
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <button
              className={iconButton}
              aria-label={t('git.tags.title')}
              data-tip={t('git.tags.title')}
              onClick={() => setTagsDialog({ browse: true })}
            >
              <Icon name="git-tag" size={15} />
            </button>
            <button
              className={iconButton}
              aria-label={t('git.graph.tools')}
              data-tip={t('git.graph.tools')}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setToolsMenu({ x: rect.right, y: rect.bottom + 4, anchor: event.currentTarget })
              }}
            >
              <Icon name="more" size={14} />
            </button>
          </div>
        </div>
      )}
      <div
        className="git-history-filterbar flex h-10 shrink-0 items-center gap-2 overflow-x-auto border-b border-line-soft bg-panel px-1"
        onPointerDownCapture={(event) => {
          if (filtersLocked && event.target instanceof Element && event.target.closest(':disabled'))
            showUnlockHint()
        }}
      >
        <div
          className={`git-input-with-actions git-history-search${codeMode ? ' git-history-search-code' : ''}${inputValue ? ' git-input-with-actions-two' : ''}`}
        >
          <Picker
            label={t(codeMode ? 'git.search.code' : 'git.search.normal')}
            value={codeMode ? 'code' : 'normal'}
            disabled={filtersLocked}
            options={[
              { id: 'normal', label: t('git.search.normal') },
              { id: 'code', label: t('git.search.code') },
            ]}
            trigger={
              searchLoading ? (
                spinner
              ) : (
                <Icon
                  key={codeMode ? 'code' : 'normal'}
                  name={codeMode ? 'code' : 'search'}
                  size={14}
                />
              )
            }
            className={`absolute left-1 top-1/2 -translate-y-1/2 ${iconButton}`}
            onPick={(mode) => {
              setSearchMenu(null)
              if ((mode === 'code') !== codeMode) {
                code.change(mode === 'code' ? inputValue : null)
                changeSearch('')
              }
              searchInput.current?.focus({ preventScroll: true })
            }}
          />
          <input
            ref={searchInput}
            disabled={filtersLocked}
            value={inputValue}
            aria-busy={searchLoading}
            maxLength={512}
            onChange={(event) => {
              const value = event.target.value
              if (codeMode) {
                code.change(value)
                return
              }
              if (search && !value) {
                clearSearchAndLocateHead()
                return
              }
              changeSearch(value)
            }}
            placeholder={searchHint}
            aria-label={searchHint}
            className={control}
            title={inputValue || searchHint}
            onBlur={() => {
              if (!codeMode) rememberSearch(search)
            }}
            onKeyDown={(event) => {
              if (isCompositionKey(event.nativeEvent)) return
              if (event.key === 'Enter') {
                if (codeMode) submitCodeSearch()
                else rememberSearch(search)
              } else if (event.key === 'Escape' && code.results?.loading) code.stop()
            }}
          />
          <div className="git-input-actions">
            {codeMode && (
              <>
                <button
                  type="button"
                  className={`${iconButton} ${code.regex ? 'bg-row-selected text-accent' : ''}`}
                  disabled={filtersLocked}
                  aria-label={t('git.search.regex')}
                  data-tip={t('git.search.regex')}
                  aria-pressed={code.regex}
                  onClick={() => {
                    code.change(code.draft, !code.regex)
                    searchInput.current?.focus({ preventScroll: true })
                  }}
                >
                  <span className="font-mono font-semibold">.*</span>
                </button>
                <button
                  type="button"
                  className={iconButton}
                  disabled={!canSubmitCode}
                  aria-label={t('git.search.runCode')}
                  data-tip={t('git.search.runCode')}
                  onClick={submitCodeSearch}
                >
                  <Icon name="search" size={14} className="text-accent" />
                </button>
              </>
            )}
            <button
              type="button"
              className={iconButton}
              disabled={filtersLocked}
              aria-label={t('git.searchHistory')}
              data-tip={t('git.searchHistory')}
              aria-haspopup="dialog"
              aria-expanded={Boolean(searchMenu)}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setSearchMenu({ x: rect.right, y: rect.bottom + 4, anchor: event.currentTarget })
              }}
            >
              <Icon name="clock" size={13} />
            </button>
            {inputValue ? (
              <button
                type="button"
                className={iconButton}
                disabled={filtersLocked}
                aria-label={t('git.graph.clearSearch')}
                data-tip={t('git.graph.clearSearch')}
                onClick={() => {
                  if (codeMode) code.change('')
                  else clearSearchAndLocateHead()
                  searchInput.current?.focus({ preventScroll: true })
                }}
              >
                <Icon name="close" size={12} />
              </button>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className={iconButton}
          aria-label={t(metadata?.branch ? 'git.graph.locateCurrent' : 'git.graph.locateHead')}
          data-tip={t(metadata?.branch ? 'git.graph.locateCurrent' : 'git.graph.locateHead')}
          disabled={!metadata?.head}
          onClick={() => {
            if (metadata?.head) jumpToGitCommit(root, metadata.head)
          }}
        >
          <Icon name="locate" size={14} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t('git.graph.top')}
          data-tip={t('git.graph.top')}
          onClick={returnToHistoryStart}
        >
          <Icon name="chevron-down" className="rotate-180" size={14} />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={lockLabel}
          data-tip={lockLabel}
          aria-pressed={filtersLocked}
          onClick={() => {
            setSearchMenu(null)
            if (!filtersLocked) lockVersion.current++
            setFiltersLocked(!filtersLocked)
          }}
        >
          <Icon
            name={filtersLocked ? 'lock' : 'unlock'}
            size={14}
            className={filtersLocked ? 'text-accent' : undefined}
          />
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {filterLoading === 'filter' && !searchLoading ? spinner : null}
          {sources.length > 1 ? (
            <Picker
              disabled={filtersLocked}
              label={t('git.settings.remoteName')}
              hideLabel
              searchable
              className={dropdown}
              value={remoteSource}
              valueClassName={remoteSource ? 'text-fg-emphasis-light' : 'text-fg-emphasis'}
              onPick={(value) => {
                gitGraphJumpTargets.delete(root)
                gitGraphJumpRefs.delete(root)
                gitGraphFollowTargets.delete(root)
                setSource(value)
                rememberView({ remoteSource: value })
              }}
              options={[
                { id: '', label: t('git.graph.allSources'), tone: 'emphasis' },
                ...sources.map((name) => ({
                  id: name,
                  label: name,
                  tone: 'emphasis-light' as const,
                })),
              ]}
            />
          ) : sources.length === 1 ? (
            <span
              className="max-w-[160px] truncate text-xs text-fg-emphasis-light"
              title={sources[0]}
            >
              {sources[0]}
            </span>
          ) : null}
          <Picker
            disabled={filtersLocked}
            label={t('git.graph.graph')}
            searchable
            hideLabel
            selectedFirst
            className={`${dropdown} git-history-scope-picker`}
            minMenuWidth={400}
            maxMenuWidth={400}
            value={
              scope === 'branch'
                ? `branch:${branch}`
                : scope === 'all' && remoteMode === 'local'
                  ? 'related'
                  : scope
            }
            onPick={(value) => {
              let nextScope = scope
              let nextBranch = branch
              let nextRemoteMode = remoteMode
              if (value.startsWith('branch:')) {
                nextBranch = value.slice(7)
                nextScope = 'branch'
                beginLocationIntent({
                  kind: 'branch',
                  branch: nextBranch,
                  ref: { name: nextBranch, kind: 'local' },
                })
                rememberView({ scope: 'branch', branch: nextBranch })
              } else {
                nextBranch = ''
                nextScope = value === 'related' ? 'all' : (value as typeof scope)
                if (value === 'related' || value === 'all')
                  nextRemoteMode = value === 'related' ? 'local' : 'all'
                beginLocationIntent({
                  kind: 'head',
                  ref: { name: metadata?.branch || 'HEAD', kind: 'local' },
                })
                rememberView({
                  scope: nextScope,
                  ...(value === 'related' || value === 'all'
                    ? { remoteMode: value === 'related' ? 'local' : 'all', remote: true }
                    : {}),
                })
              }
              setScope(nextScope)
              setBranch(nextBranch)
              if (remoteMode !== nextRemoteMode) setRemoteMode(nextRemoteMode)
            }}
            options={[
              { id: 'all', label: t('git.graph.all'), tone: 'emphasis' },
              { id: 'related', label: t('git.graph.related'), tone: 'emphasis-light' },
              { id: 'current', label: t('git.graph.current'), tone: 'accent' },
              ...(metadata?.branches ?? (branch ? [branch] : [])).map((name) => ({
                id: `branch:${name}`,
                label: name,
                tone: name === metadata?.branch ? ('accent' as const) : undefined,
                contextItems: [
                  {
                    label: t('git.copyBranchName'),
                    onClick: () => void copyText(name, t('git.copyBranchName')),
                  },
                ],
              })),
            ]}
          />
          <RefVisibilityCheckbox
            disabled={filtersLocked}
            label={t('git.graph.remote')}
            value={remoteMode}
            onChange={(value) => {
              gitGraphJumpTargets.delete(root)
              gitGraphJumpRefs.delete(root)
              gitGraphFollowTargets.delete(root)
              setRemoteMode(value)
              rememberView({ remoteMode: value, remote: value !== 'none' })
            }}
          />
          <RefVisibilityCheckbox
            disabled={filtersLocked}
            label={t('git.graph.tags')}
            value={tagMode}
            onChange={(value) => {
              gitGraphJumpTargets.delete(root)
              gitGraphJumpRefs.delete(root)
              gitGraphFollowTargets.delete(root)
              setTagMode(value)
              rememberView({ tagMode: value, tags: value !== 'none' })
            }}
          />
          <Picker
            label={t('git.graph.density')}
            value={density}
            trigger={
              <Icon
                name={
                  density === 'compact' ? 'list' : density === 'default' ? 'format' : 'line-height'
                }
                size={15}
              />
            }
            className={iconButton}
            onPick={(value) =>
              useSettings.getState().patch({ graphDensity: value as typeof density })
            }
            options={[
              { id: 'compact', label: t('git.graph.compact') },
              { id: 'default', label: t('git.graph.default') },
              { id: 'comfortable', label: t('git.graph.comfortable') },
            ]}
          />
          {graphTruncated ? (
            <span
              role="status"
              aria-live="polite"
              aria-label={t('git.graph.pathsTruncated')}
              data-git-graph-truncated
              data-tip={t('git.graph.pathsTruncated')}
              title={t('git.graph.pathsTruncated')}
              className="flex h-7 shrink-0 items-center rounded border border-warning/40 px-2 text-2xs text-warning"
            >
              !
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex min-h-[150px] flex-col" style={{ height: `${height * 100}%` }}>
        <div
          ref={table}
          style={{ overflowAnchor: 'none' }}
          className="min-h-0 flex-1 overflow-auto"
          onScrollEnd={() => {
            programmaticScroll.current = false
          }}
          onWheel={(event) => {
            programmaticScroll.current = false
            if (codeActive) return
            const node = event.currentTarget,
              first = pages[0],
              last = pages.at(-1)
            if (event.deltaY < 0 && !loading && first && first.offset > 0 && node.scrollTop <= 1) {
              void load(Math.max(0, first.offset - pageSize), 'prepend')
              return
            }
            if (
              event.deltaY > 0 &&
              !loading &&
              last?.hasMore &&
              node.scrollTop + node.clientHeight >= node.scrollHeight - 1
            )
              void load(last.offset + last.commits.length, 'append')
          }}
          onPointerDown={() => {
            programmaticScroll.current = false
          }}
          onTouchStart={() => {
            programmaticScroll.current = false
          }}
          onKeyDown={(event) => {
            programmaticScroll.current = false
            if (codeActive) return
            const first = pages[0]
            if (
              ['ArrowUp', 'PageUp', 'Home'].includes(event.key) &&
              !loading &&
              first &&
              first.offset > 0 &&
              event.currentTarget.scrollTop <= 1
            )
              void load(Math.max(0, first.offset - pageSize), 'prepend')
          }}
          onScroll={(event) => {
            const node = event.currentTarget
            const top = node.scrollTop
            setViewport((current) =>
              Math.floor(current.top / ROW_HEIGHT) === Math.floor(top / ROW_HEIGHT)
                ? current
                : { ...current, top },
            )
            if (codeActive) return
            const position = graphViewportPosition(rows, top, ROW_HEIGHT, leadingRows)
            stateRef.current.offset =
              (pages[0]?.offset ?? 0) + Math.floor(position.index / pageSize) * pageSize
            stateRef.current.anchor = position.row?.commit.sha
            stateRef.current.scrollOffset = position.offset
            const last = pages.at(-1)
            const first = pages[0]
            if (
              !programmaticScroll.current &&
              !loading &&
              first &&
              first.offset > 0 &&
              top <= ROW_HEIGHT * 6
            )
              void load(Math.max(0, first.offset - pageSize), 'prepend')
            else if (
              !programmaticScroll.current &&
              !loading &&
              last?.hasMore &&
              node.scrollTop + node.clientHeight >= node.scrollHeight - ROW_HEIGHT * 6
            )
              void load(last.offset + last.commits.length, 'append')
          }}
        >
          <div
            className="min-w-[820px]"
            style={
              columnWidths
                ? {
                    minWidth: Math.max(
                      820,
                      columnWidths.reduce((sum, width) => sum + width, 0),
                    ),
                  }
                : undefined
            }
          >
            <div
              ref={header}
              data-git-graph-header
              className="git-history-graph-header sticky top-0 z-30 isolate grid h-7 items-center border-b border-line-soft bg-panel text-2xs font-semibold text-muted"
              role="row"
              style={{
                gridTemplateColumns: columns,
                isolation: 'isolate',
                zIndex: 30,
                backgroundColor: 'var(--c-panel)',
              }}
            >
              {[
                t('git.graph.graph'),
                t('git.graph.message'),
                t('git.graph.commitId'),
                t('git.graph.author'),
                t('git.graph.date'),
              ].map((label, index) => (
                <span
                  key={index}
                  role="columnheader"
                  aria-sort={
                    index === 4 ? (displayedAscending ? 'ascending' : 'descending') : undefined
                  }
                  className={`relative min-w-0 ${index === 4 ? 'h-full p-0' : 'px-2'}`}
                  onContextMenu={
                    index === 4 && !codeView
                      ? (event) => {
                          event.preventDefault()
                          event.stopPropagation()
                          setDateSortMenu({ x: event.clientX, y: event.clientY })
                        }
                      : undefined
                  }
                >
                  {index === 4 ? (
                    <button
                      type="button"
                      className="absolute inset-0 flex min-w-0 items-center justify-between gap-1 rounded px-2 text-left text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                      disabled={codeView}
                      aria-label={t(displayedAscending ? 'git.graph.oldest' : 'git.graph.newest')}
                      data-tip={t(displayedAscending ? 'git.graph.oldest' : 'git.graph.newest')}
                      title={t(displayedAscending ? 'git.graph.oldest' : 'git.graph.newest')}
                      onClick={() => setHistoryOrder(!ascending)}
                    >
                      <span className="min-w-0 truncate" title={label}>
                        {label}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <Icon name={displayedAscending ? 'arrow-down' : 'arrow-up'} size={14} />
                        {orderLoading ? (
                          <span
                            role="status"
                            aria-live="polite"
                            data-git-graph-sort-loading
                            data-tip={t('git.graph.loading')}
                            title={t('git.graph.loading')}
                            className="flex items-center"
                          >
                            <Icon name="spinner" size={12} className="animate-spin" />
                            <span className="sr-only">{t('git.graph.loading')}</span>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ) : (
                    <span className="block min-w-0 truncate" title={label}>
                      {label}
                    </span>
                  )}
                  {index < 4 ? (
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={t('git.graph.resizeColumn', { column: label })}
                      {...separatorValues[index]}
                      tabIndex={0}
                      className="absolute inset-y-0 -right-1 z-20 flex w-2 justify-center outline-none focus-visible:bg-accent/30"
                      onPointerDownCapture={(event) => event.currentTarget.focus()}
                      onDoubleClick={() => setColumnWidths(null)}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                          event.preventDefault()
                          resizeColumn(
                            index,
                            (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 50 : 10),
                          )
                        }
                      }}
                    >
                      <Splitter
                        direction="v"
                        tone="editor"
                        onDrag={(delta) => resizeColumn(index, delta)}
                      />
                    </div>
                  ) : null}
                </span>
              ))}
            </div>
            <div
              key={resultTransitionRevision}
              className={`relative ${codeView || resultTransitionRevision ? 'git-graph-result-enter' : ''}`}
              style={{ height: (renderWorking ? ROW_HEIGHT : 0) + rows.length * ROW_HEIGHT }}
            >
              {!displayedAscending && marker}
              <div className="relative" style={{ height: rows.length * ROW_HEIGHT }}>
                <div className="absolute inset-x-0" style={{ top: start * ROW_HEIGHT }}>
                  {visibleRows.map((row) => (
                    <div
                      key={row.commit.sha}
                      role="row"
                      aria-selected={selectedIds.has(row.commit.sha)}
                      tabIndex={0}
                      className={`grid h-7 cursor-pointer items-center text-xs ${selectedIds.has(row.commit.sha) ? 'bg-row-selected text-fg' : 'text-fg hover:bg-hover'} ${row.commit.sha === metadata?.head ? 'font-semibold' : ''}`}
                      style={{ gridTemplateColumns: rowColumns, height: ROW_HEIGHT }}
                      onMouseDown={(event) => {
                        if (event.button === 0 && !(event.target as Element).closest('button'))
                          event.currentTarget.focus({ preventScroll: true })
                      }}
                      onClick={(event) => selectRow(row.commit.sha, event)}
                      onCopy={copySelectedRows}
                      onDoubleClick={(event) =>
                        event.shiftKey || event.ctrlKey || event.metaKey
                          ? undefined
                          : displayedSearching || searching || codeActive
                            ? locateSearchResult(row.commit.sha)
                            : openAction(row.commit, 'checkout')
                      }
                      onKeyDown={(event) => {
                        copySelectedRows(event)
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          selectRow(row.commit.sha, event)
                        }
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        if (!selectedIds.has(row.commit.sha)) {
                          setMultiSelected([])
                          selectionAnchor.current = row.commit.sha
                          setSelected(row.commit.sha)
                        }
                        const shownLabels = [
                          ...event.currentTarget.querySelectorAll<HTMLElement>('[data-ref-kind]'),
                        ]
                          .map((label) => label.title)
                          .filter(Boolean)
                        setMenu({
                          x: event.clientX,
                          y: event.clientY,
                          commit: row.commit,
                          shownLabels,
                        })
                      }}
                    >
                      <GraphCell />
                      <div className="flex min-w-0 items-center gap-1 overflow-hidden pr-2">
                        {refs.get(row.commit.sha)?.length || row.commit.sha === metadata?.head ? (
                          <GitRefBadges
                            refs={refs.get(row.commit.sha) ?? []}
                            lane={row.colorLane}
                            laneForeground={laneForegrounds[row.colorLane % gitLaneKeys.length]}
                            sources={sources}
                            head={row.commit.sha === metadata?.head}
                            branch={metadata?.branch ?? ''}
                            onMore={(anchor, omitted) => {
                              const rect = anchor.getBoundingClientRect()
                              setExtraRefs({
                                x: rect.left,
                                y: rect.bottom + 4,
                                sha: row.commit.sha,
                                anchor,
                                names: omitted.map((ref) => ref.name),
                              })
                            }}
                          />
                        ) : null}
                        <span className="min-w-[10%] flex-1 truncate" title={row.commit.subject}>
                          {row.commit.subject}
                        </span>
                      </div>
                      <span className="truncate px-2 font-mono text-muted" title={row.commit.sha}>
                        {row.commit.sha.slice(0, 8)}
                      </span>
                      <span
                        className={`truncate px-2 ${gitAuthorClass(row.commit.email, identityEmail)}`}
                        title={`${row.commit.author} <${row.commit.email}>`}
                      >
                        {row.commit.author}{' '}
                        <span className="text-muted">&lt;{row.commit.email}&gt;</span>
                      </span>
                      <span
                        className={`truncate px-2 ${gitCommitDay(row.commit.time) === 'today' ? 'text-fg-emphasis-light' : 'text-muted'}`}
                        title={date(row.commit.time)}
                      >
                        {shortDate(row.commit.time)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {displayedAscending && marker}
              <GraphBoundary>
                <GraphLayer
                  rows={layout}
                  width={columnWidths?.[0] ?? graphWidth}
                  ascending={displayedAscending}
                  head={metadata?.head ?? ''}
                  visibleStart={graphVisibleStart}
                  visibleEnd={graphVisibleEnd}
                  showWorkingNode={renderWorking}
                  rowHeight={ROW_HEIGHT}
                />
              </GraphBoundary>
            </div>
            {(code.results?.error ?? error) ? (
              <div role="alert" className="p-4 text-xs text-danger">
                {code.results?.error ?? error}
              </div>
            ) : !(code.results?.loading ?? loading) && !rows.length ? (
              <div className="p-4 text-xs text-muted">{t('git.graph.empty')}</div>
            ) : null}
          </div>
        </div>
        {code.results ? (
          <div
            data-code-search-footer
            className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-line-soft px-3 text-2xs text-muted"
          >
            {codeView && rows.length ? (
              <span className="tabular-nums">
                {firstOffset + 1}–{firstOffset + rows.length}
              </span>
            ) : null}
            {code.results.loading ? (
              <>
                <span role="status">{t('git.graph.loading')}</span>
                <button className="ml-auto text-accent hover:underline" onClick={code.stop}>
                  {t('common.cancel')}
                </button>
              </>
            ) : code.results.error ? (
              <button
                className="ml-auto text-accent hover:underline disabled:opacity-40"
                disabled={!canSubmitCode}
                onClick={submitCodeSearch}
              >
                {t('common.retry')}
              </button>
            ) : (
              code.matchesDraft && (
                <>
                  {firstOffset > 0 && (
                    <button className="hover:text-fg" onClick={() => void code.run('previous')}>
                      {t('git.graph.previous')}
                    </button>
                  )}
                  {pages.at(-1)?.hasMore && (
                    <button
                      className="ml-auto text-accent hover:underline"
                      onClick={() => void code.run('more')}
                    >
                      {t('git.search.moreCode')}
                    </button>
                  )}
                </>
              )
            )}
          </div>
        ) : (
          <div className="flex h-7 shrink-0 items-center gap-2 border-t border-line-soft px-3 text-2xs text-muted">
            <span className="tabular-nums">
              {pages[0]?.offset ?? 0}–{(pages[0]?.offset ?? 0) + rows.length}
            </span>
            {(pages[0]?.offset ?? 0) > 0 ? (
              <button
                className="hover:text-fg"
                disabled={loading || !pageMatches}
                onClick={() => void load(Math.max(0, pages[0].offset - pageSize))}
              >
                {t('git.graph.previous')}
              </button>
            ) : null}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {rows.length ? (
                <button
                  type="button"
                  className={iconButton}
                  aria-label={t('git.graph.bottom')}
                  data-tip={t('git.graph.bottom')}
                  title={t('git.graph.bottom')}
                  disabled={loading || !pageMatches}
                  onClick={scrollToHistoryBottom}
                >
                  <Icon name="chevron-down" size={14} />
                </button>
              ) : null}
              {pages.at(-1)?.hasMore ? (
                <button
                  className="hover:text-fg"
                  disabled={loading || !pageMatches}
                  onClick={() =>
                    void load(
                      (pages.at(-1)?.offset ?? 0) + (pages.at(-1)?.commits.length ?? 0),
                      'append',
                    )
                  }
                >
                  {loading ? t('git.graph.loading') : t('git.graph.more')}
                </button>
              ) : loading ? (
                <span>{t('git.graph.loading')}</span>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <Splitter
        direction="h"
        tone="editor"
        onDrag={(delta) =>
          setHeight((value) =>
            gitGraphPaneSize('history', value + delta / (container.current?.clientHeight || 1)),
          )
        }
      />
      <div className="flex min-h-0 flex-1">
        <div
          ref={fileDetails}
          className="flex min-h-0 min-w-[180px] flex-col border-r border-line-soft"
          style={{ width: `${width * 100}%` }}
        >
          <div
            className="flex min-h-[60px] shrink-0 flex-col"
            style={{ height: `${filesHeight * 100}%` }}
          >
            <div className="flex h-7 shrink-0 items-center border-b border-line-soft bg-panel px-2">
              <Picker
                label={t('git.graph.fileView')}
                hideLabel
                value={fileMode}
                onPick={(value) => setFileMode(value as typeof fileMode)}
                options={[
                  { id: 'list', label: t('git.graph.fileList') },
                  { id: 'tree', label: t('git.graph.fileTree') },
                ]}
              />
              {aiEnabled && (
                <button
                  className="ml-auto ai-accent"
                  aria-label={aiSummary}
                  data-tip={aiSummary}
                  onClick={() =>
                    reviewAi(
                      root,
                      selected && selected !== '*'
                        ? selectedIds.size > 1
                          ? {
                              kind: 'selection',
                              items: [...selectedIds].map((revision) => ({
                                kind: 'commit' as const,
                                revision,
                                parent: revision === selected ? (selectedParent ?? '') : '',
                              })),
                            }
                          : { kind: 'commit', revision: selected, parent: selectedParent ?? '' }
                        : { kind: 'branch', revision: metadata?.head ?? '' },
                      aiSummary,
                    )
                  }
                >
                  <span className="ai-glyph" aria-hidden="true" />
                </button>
              )}
            </div>
            <GitGraphFiles
              files={visibleFiles}
              revision={selected === '*' ? null : selected}
              parent={selectedParent ?? ''}
              tree={fileMode === 'tree'}
              selected={visibleFile}
              onSelect={setFile}
            />
            {filesLoading && !visibleFiles.length ? (
              <p className="p-3 text-xs text-muted">{t('diff.loadingFile')}</p>
            ) : filePageAction && filesKey === selectedFilesKey ? (
              <button
                className="shrink-0 px-3 py-1 text-left text-xs text-muted hover:text-fg"
                disabled={filePageAction === 'loading'}
                onClick={() => void loadFiles(filesOffset.current > 0)}
              >
                {t(
                  filePageAction === 'loading'
                    ? 'diff.loadingFile'
                    : filePageAction === 'retry'
                      ? 'common.retry'
                      : 'git.graph.more',
                )}
              </button>
            ) : null}
          </div>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={t('git.graph.resizeFileDetails')}
            aria-valuenow={Math.round(filesHeight * 100)}
            aria-valuemin={gitGraphPaneBounds.filesHeight.min * 100}
            aria-valuemax={gitGraphPaneBounds.filesHeight.max * 100}
            tabIndex={0}
            className="shrink-0 outline-none focus-visible:bg-accent/30"
            onPointerDownCapture={(event) => event.currentTarget.focus()}
            onDoubleClick={() => setFilesHeight(gitGraphPaneSize('filesHeight'))}
            onKeyDown={(event) => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault()
                setFilesHeight((value) =>
                  gitGraphPaneSize(
                    'filesHeight',
                    value + (event.key === 'ArrowDown' ? 0.03 : -0.03),
                  ),
                )
              }
            }}
          >
            <Splitter
              direction="h"
              tone="editor"
              onDrag={(delta) =>
                setFilesHeight((value) =>
                  gitGraphPaneSize(
                    'filesHeight',
                    value + delta / (fileDetails.current?.clientHeight || 1),
                  ),
                )
              }
            />
          </div>
          <div className="min-h-[40px] flex-1 select-text overflow-x-hidden overflow-y-auto p-3 text-xs">
            {selectedDetail ? (
              <>
                <div className="mb-3 flex items-start gap-3">
                  <GitAvatar email={selectedDetail.email} name={selectedDetail.author} />
                  <p
                    className="min-w-0 flex-1 cursor-text break-words font-semibold"
                    onDoubleClick={() =>
                      void copyText(
                        [selectedDetail.subject, selectedDetail.body].filter(Boolean).join('\n\n'),
                      )
                    }
                  >
                    {selectedDetail.subject}
                  </p>
                </div>
                <p
                  className="cursor-text break-all font-mono text-muted"
                  onDoubleClick={() => void copyText(selectedDetail.sha)}
                >
                  <span className="text-fg">{selectedDetail.sha.slice(0, 8)}</span>
                  {selectedDetail.sha.slice(8)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-muted">{t('git.graph.parent')}:</span>
                  {selectedDetail.parents.map((sha) => (
                    <button
                      key={sha}
                      className="font-mono text-accent hover:underline"
                      onClick={() => {
                        jumpToGitCommit(root, sha)
                      }}
                    >
                      {sha.slice(0, 8)}
                    </button>
                  ))}
                </div>
                <div className="mt-2">
                  <GitCommitAttribution root={root} commit={selectedContent ?? selectedDetail} />
                </div>
                {selectedFullDetail &&
                (selectedFullDetail.labels.length > 0 || selectedFullDetail.labelsTruncated) ? (
                  <div
                    className="mt-2 flex min-w-0 max-w-full flex-wrap items-center gap-1"
                    data-graph-labels
                  >
                    <span className="shrink-0 text-muted">{t('git.graph.references')}:</span>
                    {selectedFullDetail.labels.map((label) => (
                      <span
                        key={`${label.kind}:${label.name}`}
                        data-graph-label-kind={label.kind}
                        title={label.name}
                        className="inline-flex min-w-0 max-w-full break-all rounded border border-fg/25 bg-fg/5 px-1 py-px text-fg/70"
                      >
                        {label.name}
                      </span>
                    ))}
                    {selectedFullDetail.labelsTruncated ? (
                      <span className="text-warning">{t('git.graph.referencesTruncated')}</span>
                    ) : null}
                    <button
                      type="button"
                      data-copy-graph-labels
                      className="ml-0.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:cursor-default disabled:opacity-40"
                      aria-label={t('git.graph.copyReferences')}
                      title={t('git.graph.copyReferences')}
                      data-tip={t('git.graph.copyReferences')}
                      disabled={!selectedFullDetail.labels.length}
                      onClick={() =>
                        void copyText(
                          selectedFullDetail.labels.map((label) => label.name).join(' '),
                          t('git.graph.copyReferences'),
                        )
                      }
                    >
                      <Icon name="copy" size={13} />
                    </button>
                  </div>
                ) : null}
                <pre
                  className="mt-3 cursor-text whitespace-pre-wrap break-words font-sans"
                  onDoubleClick={() =>
                    void copyText(
                      [selectedDetail.subject, selectedDetail.body].filter(Boolean).join('\n\n'),
                    )
                  }
                >
                  {selectedDetail.body}
                </pre>
              </>
            ) : (
              <p className="text-muted">
                {selected === '*' ? t('git.graph.working') : t('git.graph.select')}
              </p>
            )}
          </div>
        </div>
        <Splitter
          direction="v"
          onDrag={(delta) =>
            setWidth((value) =>
              gitGraphPaneSize(
                'detailsWidth',
                value + delta / (container.current?.clientWidth || 1),
              ),
            )
          }
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex h-7 shrink-0 items-center gap-2 border-b border-line-soft bg-panel px-3 text-xs">
            <GitFilePreviewTitle file={visibleFileEntry} />
            {selectedDetail && selectedDetail.parents.length > 1 ? (
              <Picker
                label={t('git.graph.parent')}
                hideLabel
                className={dropdown}
                value={selectedParent ?? ''}
                onPick={setParent}
                options={selectedDetail.parents.map((sha, index) => ({
                  id: sha,
                  label: `${index + 1}: ${sha.slice(0, 8)}`,
                }))}
              />
            ) : null}
            {whitespace.control}
            {!image ? (
              <Picker
                label={t('diff.view')}
                hideLabel
                value={view}
                onPick={(value) => setView(value as typeof view)}
                options={[
                  { id: 'unified', label: t('diff.unified') },
                  { id: 'split', label: t('diff.split') },
                  { id: 'blame', label: t('diff.blame') },
                ]}
              />
            ) : null}
          </div>
          {!suspended && image ? (
            <Suspense fallback={<span>{t('diff.loading')}</span>}>
              <GitImagePreview
                root={root}
                rel={visibleFile}
                sha={selected === '*' ? null : selected}
                parent={selectedParent}
                epoch={epoch}
              />
            </Suspense>
          ) : !suspended && visibleFile && view === 'blame' ? (
            <GitBlameView
              root={root}
              rel={visibleFile}
              sha={
                selected === '*'
                  ? null
                  : visibleFileEntry?.status === 'D'
                    ? selectedParent
                    : selected
              }
              patch={diffKey === selectedDiffKey && !visibleDiffError ? patch : ''}
              changedSide={visibleFileEntry?.status === 'D' && selected !== '*' ? 'old' : 'new'}
              epoch={selected === '*' ? epoch : undefined}
            />
          ) : filesLoading ? (
            <p className="p-4 text-xs text-muted">{t('diff.loadingFile')}</p>
          ) : diffLoading ? (
            <p className="p-4 text-xs text-muted">{t('diff.loading')}</p>
          ) : visibleDiffError ? (
            <div className="p-4 text-xs text-danger">{visibleDiffError}</div>
          ) : (
            <GitPatchPreview
              aiExplain={
                aiEnabled && selected && selected !== '*'
                  ? {
                      label: aiSummary,
                      run: (selection) =>
                        explainAiExcerpt(
                          root,
                          {
                            kind: 'commit',
                            revision: selected,
                            parent: selectedParent ?? '',
                            paths: visibleFile ? [visibleFile] : [],
                          },
                          aiSummary,
                          selection,
                        ),
                    }
                  : undefined
              }
              patch={diffKey === selectedDiffKey ? patch : ''}
              onShowWhitespace={whitespace.showAll}
              split={view === 'split'}
            />
          )}
        </div>
      </div>
      {extraRefs && refs.has(extraRefs.sha) ? (
        <ContextMenu
          {...extraRefs}
          maxHeight={300}
          items={extraRefs.names.map((name) => ({
            label: t('git.graph.copyRef', { name }),
            onClick: () => void copyText(name, name),
          }))}
          onClose={() => setExtraRefs(null)}
        />
      ) : null}
      {remoteBrowser.menu}
      {toolsMenu ? (
        <ContextMenu
          {...toolsMenu}
          align="end"
          items={[
            { label: t('git.openRemote'), onClick: () => remoteBrowser.toggle(toolsMenu.anchor) },
            { label: t('git.settings.title'), onClick: () => setSettingsOpen(true) },
            { type: 'separator' },
            { label: t('git.graph.openGitFolder'), onClick: () => void projectTool('folder') },
            { label: t('git.graph.openGitTerminal'), onClick: () => void projectTool('terminal') },
            { type: 'separator' },
            {
              label: t('git.resetAll'),
              danger: true,
              disabled: Boolean(busy),
              onClick: () => void resetPrimary(),
            },
          ]}
          onClose={() => setToolsMenu(null)}
        />
      ) : null}
      {dateSortMenu ? (
        <ContextMenu
          {...dateSortMenu}
          items={[
            {
              label: t('git.graph.newest'),
              icon: 'arrow-up',
              checked: !ascending,
              checkOnly: true,
              onClick: () => setHistoryOrder(false),
            },
            {
              label: t('git.graph.oldest'),
              icon: 'arrow-down',
              checked: ascending,
              checkOnly: true,
              onClick: () => setHistoryOrder(true),
            },
          ]}
          onClose={() => setDateSortMenu(null)}
        />
      ) : null}
      {menu ? (
        <ContextMenu
          scrollBoundary={table.current ?? undefined}
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {comparison.dialog}
      {tagsDialog && metadata ? (
        <GitTagsDialog
          root={root}
          head={metadata.head}
          initialTarget={tagsDialog.target}
          browse={tagsDialog.browse}
          onClose={() => setTagsDialog(null)}
          onChanged={() => setReload((value) => value + 1)}
        />
      ) : null}
      {repositoryDialog ? (
        <GitRepositoryDialog
          root={root}
          mode={repositoryDialog}
          onClose={() => setRepositoryDialog(null)}
          onChanged={() => setReload((value) => value + 1)}
        />
      ) : null}
      {workflowDialog ? (
        <GitDialogs dialog={workflowDialog} onClose={() => setWorkflowDialog(null)} />
      ) : null}
      {settingsOpen ? <GitSettings root={root} onClose={() => setSettingsOpen(false)} /> : null}
      {dialog ? (
        <GitHistoryDialogs
          dialog={dialog}
          onClose={closeDialog}
          onChanged={() => setReload((value) => value + 1)}
        />
      ) : null}{' '}
      {searchMenu ? (
        <GitCommitHistory
          root={root}
          kind="search"
          recentQueries={codeMode ? code.recent : undefined}
          {...searchMenu}
          onPick={(value) => {
            if (codeMode) code.change(value)
            else {
              changeSearch(value)
              rememberSearch(value)
            }
            setSearchMenu(null)
            searchInput.current?.focus({ preventScroll: true })
          }}
          onClose={(restore) => {
            if (restore) searchMenu.anchor.focus({ preventScroll: true })
            setSearchMenu(null)
          }}
        />
      ) : null}
    </div>
  )
}
