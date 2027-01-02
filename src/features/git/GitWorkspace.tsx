import { useGitComparison } from './components/useGitComparison'
import { GitTrackingBadges } from './components/GitTrackingBadges'
import { gitActionEnabled } from './lib/gitActionAvailability'
import { publishMascotProject } from '../ai/mascot-project'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import { VirtualList } from './components/VirtualList'
import { gitOperationLabel } from './lib/gitOperationLabel'
import { FileIconSprite } from './components/FileIcon'
import { useSettings } from './store/settings'
import { useTabs } from './store/tabs'
import { refreshEditedWorktree } from './lib/worktreeEditor'
import { confirmAndRunGitAction, gitActionMenuTone, runGitAction } from './lib/gitActions'
import {
  gitActionOperationEvent,
  gitActionProjectKey,
  matchingGitActionBranches,
  type GitActionOperation,
} from './lib/gitActionTriggers'
import actionDefaults from './lib/gitActionDefaults.json'
import { jumpToGitCommit, previewGitBranch } from './lib/gitGraphState'
import { branchSidebarRows } from './lib/branchTree'
import { patchRepositoryView } from './lib/repositoryView'
import { performStashAction, applyPreviousStash } from './lib/gitStashActions'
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
import { listen, type UnlistenFn } from '../../lib/window-events'
import {
  api,
  errorCode,
  type GitBranch,
  type GitActionProjectOption,
  type GitStashEntry,
  type GitActions,
  type GitCleanupKind,
} from './lib/ipc'
import { useWorkspace } from './store/workspace'
import {
  useGit,
  branchMutation,
  canRefreshInBackground,
  checkoutBranch,
  projectPreferencesPending,
} from './store/git'
import { useTaskStore } from './store/tasks'
import { useUi } from './store/ui'
import { useT, useLocale } from './i18n'
import { copyText } from './lib/clipboard'
import { reportGitError } from './lib/gitErrors'
import { Icon, type IconName } from './components/Icon'
import { GitGraphView } from './components/GitGraphView'
import { GitFilesPage } from './components/GitFilesPage'
import { WorkspaceEditor } from './components/WorkspaceEditor'
import { GitPullDialog } from './components/GitPullDialog'
import { GitRepositoryDialog } from './components/GitRepositoryDialog'
import { GitSettings } from './components/GitSettings'
import { useOpenRemote } from './components/useOpenRemote'
import { GitDialogs, type GitDialog } from './components/GitDialogs'
import { GitTagsDialog } from './components/GitTagsDialog'
import { GitStashBrowser } from './components/GitStashBrowser'
import { GitActionsDialog } from './components/GitActionsDialog'
import { GitActionResultDialog } from './components/GitActionResultDialog'
import {
  GitActionTriggerPopover,
  type GitActionTriggerPrompt,
} from './components/GitActionTriggerPopover'
import { GitRepairDialog } from './components/GitRepairDialog'
import { GitCommandHistoryDialog } from './components/GitCommandHistoryDialog'
import { GitShellDialogs } from './components/GitShellDialogs'
import { GitErrorDialog } from './components/GitErrorDialog'
import { ContextMenu, type MenuItem } from './components/ContextMenu'
import { branchContextMenuItems } from './components/branchContextMenu'
import { BranchMenu } from './components/BranchMenu'
import { Splitter } from './components/Splitter'
import { useAiAvailable, AI_LOCATE_EVENT, aiLabel, attachAi, reviewAi } from '../ai/entry'
export type GitWorkspaceOptions = {
  root: string
  name: string
  projectRoot?: string
  actionProjects?: GitActionProjectOption[]
  isWorktree?: boolean
  locale?: string
  onWorktree: (anchor?: HTMLElement) => void
  onSettings: () => void
  onOpenRepositoryList?: () => void
  onError?: (error: unknown) => void
}
const GitCleanupDialog = lazy(() => import('./components/GitCleanupDialog'))
const GitTagSyncDialog = lazy(() => import('./components/GitTagSyncDialog'))
const GitNestedPanel = lazy(() => import('./components/GitNestedPanel'))
const GitFetchDialog = lazy(() => import('./components/GitFetchDialog'))
const GitFlowDialog = lazy(() => import('./components/GitFlowDialog'))
const GitLfsDialog = lazy(() => import('./components/GitLfsDialog'))
const GitRescueDialog = lazy(() => import('./components/GitRescueDialog'))
const GitFileHistoryDialog = lazy(() => import('./components/GitFileHistoryDialog'))
const AiHost = lazy(() => import('../ai/AiHost'))

const emptyActionProjects: GitActionProjectOption[] = []
const recentFetch = new Map<string, number>()
const pageNavigation = new Map<string, 'files' | 'history'>()
function withTriggerPromptDeadline(prompt: GitActionTriggerPrompt): GitActionTriggerPrompt {
  return {
    ...prompt,
    deadline: Date.now() + (prompt.action.trigger?.promptTimeoutSeconds ?? 10) * 1000,
  }
}
function activateFirstTriggerPrompt(prompts: GitActionTriggerPrompt[]): GitActionTriggerPrompt[] {
  if (!prompts.length || prompts[0].deadline > 0) return prompts
  return [withTriggerPromptDeadline(prompts[0]), ...prompts.slice(1)]
}
async function fetchRepositoryIfDue(root: string) {
  const git = useGit.getState(),
    preferences = git.projectPreferences[root] ?? git.preferences
  if (
    !preferences.backgroundFetch ||
    projectPreferencesPending(root) ||
    !canRefreshInBackground(root) ||
    !isWindowForeground() ||
    Date.now() - (recentFetch.get(root) ?? 0) <= 15 * 60 * 1000
  )
    return false
  recentFetch.set(root, Date.now())
  return git.fetch(root, 'background')
}
const sidebarNavigation = new Map<
  string,
  {
    width: number
    sections: { branches: boolean; stashes: boolean; submodules: boolean; subtrees: boolean }
    collapsedBranchGroups: string[]
    branchScroll: number
    stashScroll: number
    scroll?: number
  }
>()
export function forgetRepositoryNavigation(root: string) {
  pageNavigation.delete(root)
  sidebarNavigation.delete(root)
  recentFetch.delete(root)
}
export function GitWorkspace({
  root,
  name,
  projectRoot = root,
  actionProjects = emptyActionProjects,
  isWorktree = false,
  onWorktree,
  onSettings,
  onOpenRepositoryList,
}: GitWorkspaceOptions) {
  const aiEnabled = useAiAvailable()
  const [page, setPage] = useState<'files' | 'history'>(pageNavigation.get(root) ?? 'history')
  const navigate = useCallback(
    (next: 'files' | 'history') => {
      pageNavigation.set(root, next)
      if (pageNavigation.size > 128) pageNavigation.delete(pageNavigation.keys().next().value!)
      setPage(next)
      useUi.getState().setActivityView(next === 'files' ? 'git' : 'history')
    },
    [root],
  )
  useEffect(() => {
    const locate = (event: Event) => {
      if ((event as CustomEvent<string>).detail === root) navigate('files')
    }
    window.addEventListener(AI_LOCATE_EVENT, locate)
    return () => window.removeEventListener(AI_LOCATE_EVENT, locate)
  }, [root, navigate])
  const savedSidebar = sidebarNavigation.get(root)
  const sidebarScroll = useRef<HTMLDivElement>(null)
  const locale = useLocale()
  const t = useT(),
    status = useGit((s) => s.statuses[root]),
    busy = useGit((s) => s.busy),
    actionExecution = useGit((s) => s.actionExecution)
  const autoRefresh = useSettings((s) => s.gitAutoRefresh),
    refreshInterval = useSettings((s) => s.gitRefreshIntervalSeconds),
    editorEnabled = useSettings((s) => s.builtinTextEditor),
    branchTreeView = useSettings((s) => s.gitRepositoryViews[root]?.branchTree === true)
  const branches = useGit((s) => s.branches[root]),
    [sidebarWidth, setSidebarWidth] = useState(savedSidebar?.width ?? 216),
    [sections, setSections] = useState(
      savedSidebar?.sections ?? {
        branches: true,
        stashes: false,
        submodules: false,
        subtrees: false,
      },
    )
  const [collapsedBranchGroups, setCollapsedBranchGroups] = useState(
    () => new Set(savedSidebar?.collapsedBranchGroups ?? []),
  )
  const [worktreeBranches, setWorktreeBranches] = useState<Set<string> | null>(null)
  const worktreeRead = useRef(0)
  useEffect(() => {
    const request = ++worktreeRead.current
    setWorktreeBranches(null)
    void api
      .gitWorktreeList(root)
      .then((worktrees) => {
        if (worktreeRead.current === request)
          setWorktreeBranches(new Set(worktrees.map(({ branch }) => branch).filter(Boolean)))
      })
      .catch((error) => {
        if (worktreeRead.current === request) {
          setWorktreeBranches(null)
          reportGitError(error, root)
        }
      })
    return () => {
      worktreeRead.current += 1
    }
  }, [root, branches?.branches])
  const localBranches = useMemo(
    () => (branches?.branches ?? []).filter((branch) => branch.kind === 'local'),
    [branches],
  )
  const branchRows = useMemo(
    () => branchSidebarRows(localBranches, branchTreeView, collapsedBranchGroups),
    [localBranches, branchTreeView, collapsedBranchGroups],
  )
  const sidebarState = useRef({
    width: sidebarWidth,
    sections,
    collapsedBranchGroups: savedSidebar?.collapsedBranchGroups ?? [],
    branchScroll: savedSidebar?.branchScroll ?? 0,
    stashScroll: savedSidebar?.stashScroll ?? 0,
    scroll: savedSidebar?.scroll ?? 0,
  })
  sidebarState.current.width = sidebarWidth
  sidebarState.current.sections = sections
  sidebarState.current.collapsedBranchGroups = [...collapsedBranchGroups].slice(-256)
  useEffect(
    () => () => {
      sidebarNavigation.delete(root)
      sidebarNavigation.set(root, sidebarState.current)
      if (sidebarNavigation.size > 128)
        sidebarNavigation.delete(sidebarNavigation.keys().next().value!)
    },
    [root],
  )
  const comparison = useGitComparison(root)
  const branchTrigger = useRef<HTMLElement | null>(null)
  const closeBranchPicker = () => {
    setBranchPicker(null)
    branchTrigger.current?.focus({ preventScroll: true })
  }
  const [branchPicker, setBranchPicker] = useState<'all' | 'remote' | null>(null)
  const [stashes, setStashes] = useState<GitStashEntry[]>([]),
    [repositoryDialog, setRepositoryDialog] = useState<'branches' | 'push' | null>(null)
  const [stashRevision, setStashRevision] = useState(0),
    [stashMenu, setStashMenu] = useState<{ x: number; y: number; entry: GitStashEntry } | null>(
      null,
    )
  const [pullDialog, setPullDialog] = useState(false)
  const sidebarRestored = useRef(false)
  useLayoutEffect(() => {
    const node = sidebarScroll.current
    if (!node || sidebarRestored.current) return
    const top = savedSidebar?.scroll ?? 0
    node.scrollTop = top
    if (node.scrollTop >= top || !top) sidebarRestored.current = true
  }, [localBranches.length, stashes.length])
  const [fetchDialog, setFetchDialog] = useState(false)
  const [tool, setTool] = useState<'flow' | 'lfs' | 'rescue' | null>(null)
  const [fileHistory, setFileHistory] = useState<{ rel: string; revision: string | null } | null>(
    null,
  )
  const fileToolRequest = useRef('')
  useEffect(() => {
    const event = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          root: string
          rel: string
          revision: string | null
          staged: boolean
          action: string
        }>
      ).detail
      if (detail.root !== root) return
      if (detail.action === 'history') {
        setFileHistory({ rel: detail.rel, revision: detail.revision })
        return
      }
      if (fileToolRequest.current) void api.gitCancelRead(fileToolRequest.current).catch(() => {})
      const id = `file-tool:${crypto.randomUUID()}`
      fileToolRequest.current = id
      const operation =
        detail.action === 'open-with'
          ? api.gitOpenWith(root, detail.rel, detail.revision, detail.staged, id, t('git.openWith'))
          : api.gitQuickLook(root, detail.rel, detail.revision, detail.staged, id)
      void operation
        .catch((error) => {
          if (fileToolRequest.current === id && errorCode(error) !== 'git.readCancelled')
            reportGitError(error, root)
        })
        .finally(() => {
          if (fileToolRequest.current === id) fileToolRequest.current = ''
        })
    }
    window.addEventListener('gitgt:file-tool', event)
    return () => {
      window.removeEventListener('gitgt:file-tool', event)
      if (fileToolRequest.current) void api.gitCancelRead(fileToolRequest.current).catch(() => {})
      fileToolRequest.current = ''
    }
  }, [root, t])
  const [workflow, setWorkflow] = useState<GitDialog | null>(null),
    [settings, setSettings] = useState(false),
    [tags, setTags] = useState<'manage' | 'browse' | null>(null),
    [tagSync, setTagSync] = useState(false),
    [stashBrowser, setStashBrowser] = useState(false),
    [stashBrowserSelection, setStashBrowserSelection] = useState<string | undefined>(),
    [commandHistory, setCommandHistory] = useState(false),
    [repair, setRepair] = useState(false)
  const openStashBrowser = (selection?: string) => {
    setStashBrowserSelection(selection)
    setStashBrowser(true)
  }
  const [actions, setActions] = useState<GitActions | null>(null),
    [actionDialog, setActionDialog] = useState<{ initial?: string; autoRun?: boolean } | null>(null)
  const [actionOutputIds, setActionOutputIds] = useState<string[]>([])
  const actionOutputIdsRef = useRef<string[]>([])
  const actionOutputOverflowWarned = useRef(false)
  const actionOutputId = actionOutputIds[0] ?? null
  const actionsRef = useRef<GitActions | null>(null)
  const actionsLoad = useRef<Promise<GitActions> | null>(null)
  const actionButtonRef = useRef<HTMLButtonElement>(null)
  const actionTriggerAlive = useRef(true)
  const processedTriggerOperations = useRef(new Set<string>())
  const automaticTriggerIds = useRef(new Set<string>())
  const triggerOperationChecks = useRef(new Set<string>())
  const automaticTriggerQueue = useRef(Promise.resolve())
  const triggerIdleWaiters = useRef(new Set<() => void>())
  const triggerPromptsRef = useRef<GitActionTriggerPrompt[]>([])
  const [triggerPrompts, setTriggerPrompts] = useState<GitActionTriggerPrompt[]>([])
  const updatePreparationActivity = useCallback(() => {
    if (!actionTriggerAlive.current) return
    useGit
      .getState()
      .setUpdatePreparationActivity(
        automaticTriggerIds.current.size + triggerOperationChecks.current.size,
        triggerPromptsRef.current.length,
      )
  }, [])
  const updateActions = useCallback((config: GitActions) => {
    actionsRef.current = config
    if (actionTriggerAlive.current) setActions(config)
  }, [])
  const queueActionOutput = useCallback(
    (executionId: string) => {
      if (!actionTriggerAlive.current) return
      const current = actionOutputIdsRef.current
      if (current.includes(executionId)) return
      if (current.length >= actionDefaults.limits.triggerQueue) {
        if (!actionOutputOverflowWarned.current) {
          actionOutputOverflowWarned.current = true
          useUi.getState().toast(t('git.actions.trigger.resultQueueFull'), 'warning')
        }
        return
      }
      const next = [...current, executionId]
      useTaskStore.getState().retainResult(executionId)
      actionOutputIdsRef.current = next
      setActionOutputIds(next)
    },
    [t],
  )
  const closeActionOutput = useCallback(() => {
    const closed = actionOutputIdsRef.current[0]
    const next = actionOutputIdsRef.current.slice(1)
    if (closed) useTaskStore.getState().releaseResult(closed)
    actionOutputIdsRef.current = next
    if (next.length < actionDefaults.limits.triggerQueue) actionOutputOverflowWarned.current = false
    setActionOutputIds(next)
  }, [])
  useEffect(
    () => () => {
      for (const executionId of actionOutputIdsRef.current)
        useTaskStore.getState().releaseResult(executionId)
      actionOutputIdsRef.current = []
    },
    [],
  )
  const loadActions = useCallback(
    (refresh = false) => {
      if (!refresh && actionsRef.current) return Promise.resolve(actionsRef.current)
      if (actionsLoad.current) return actionsLoad.current
      const request = api
        .gitActions()
        .then((config) => {
          updateActions(config)
          return config
        })
        .finally(() => {
          if (actionsLoad.current === request) actionsLoad.current = null
        })
      actionsLoad.current = request
      return request
    },
    [updateActions],
  )
  const waitForGitIdle = useCallback(() => {
    const idle = () => {
      const current = useGit.getState()
      return !current.busy && !current.actionExecution && !current.isIndexPending(root)
    }
    if (idle() || !actionTriggerAlive.current) return Promise.resolve()
    return new Promise<void>((resolve) => {
      let done = false
      let unsubscribe = () => {}
      const finish = () => {
        if (done) return
        done = true
        unsubscribe()
        triggerIdleWaiters.current.delete(finish)
        resolve()
      }
      triggerIdleWaiters.current.add(finish)
      unsubscribe = useGit.subscribe(() => {
        if (idle() || !actionTriggerAlive.current) finish()
      })
      if (idle() || !actionTriggerAlive.current) finish()
    })
  }, [root])
  const queueTriggeredAction = useCallback(
    (prompt: GitActionTriggerPrompt) => {
      const queued = automaticTriggerIds.current
      if (queued.has(prompt.id)) return
      if (queued.size >= actionDefaults.limits.triggerQueue) {
        useUi.getState().toast(t('git.actions.trigger.queueFull'), 'warning')
        return
      }
      queued.add(prompt.id)
      updatePreparationActivity()
      automaticTriggerQueue.current = automaticTriggerQueue.current
        .catch(() => {})
        .then(async () => {
          await waitForGitIdle()
          if (!actionTriggerAlive.current) return
          await runGitAction(
            root,
            prompt.action,
            (executionId) => {
              if (prompt.showOutput && actionTriggerAlive.current) queueActionOutput(executionId)
            },
            prompt.showOutput,
          )
        })
        .catch((error) => reportGitError(error, root, prompt.action.name))
        .finally(() => {
          queued.delete(prompt.id)
          updatePreparationActivity()
        })
    },
    [queueActionOutput, root, t, updatePreparationActivity, waitForGitIdle],
  )
  const enqueueTriggerPrompt = useCallback(
    (prompt: GitActionTriggerPrompt) => {
      const now = Date.now()
      let current = triggerPromptsRef.current.filter(
        (item) => item.deadline === 0 || item.deadline > now,
      )
      while (current[0]?.deadline && current[0].deadline <= now) current = current.slice(1)
      current = activateFirstTriggerPrompt(current)
      if (current.some((item) => item.id === prompt.id)) {
        triggerPromptsRef.current = current
        setTriggerPrompts(current)
        updatePreparationActivity()
        return
      }
      if (current.length >= actionDefaults.limits.triggerQueue) {
        triggerPromptsRef.current = current
        setTriggerPrompts(current)
        useUi.getState().toast(t('git.actions.trigger.queueFull'), 'warning')
        return
      }
      const next = activateFirstTriggerPrompt([
        ...current,
        current.length ? { ...prompt, deadline: 0 } : withTriggerPromptDeadline(prompt),
      ])
      triggerPromptsRef.current = next
      setTriggerPrompts(next)
      updatePreparationActivity()
    },
    [t, updatePreparationActivity],
  )
  const removeTriggerPrompt = useCallback(
    (id: string) => {
      const now = Date.now()
      let next = triggerPromptsRef.current.filter(
        (prompt) => prompt.id !== id && (prompt.deadline === 0 || prompt.deadline > now),
      )
      while (next[0]?.deadline && next[0].deadline <= now) next = next.slice(1)
      next = activateFirstTriggerPrompt(next)
      triggerPromptsRef.current = next
      setTriggerPrompts(next)
      updatePreparationActivity()
    },
    [updatePreparationActivity],
  )
  useEffect(() => {
    actionTriggerAlive.current = true
    void loadActions().catch(() => {})
    const refreshActions = () => void loadActions(true).catch(() => {})
    window.addEventListener('gitgt:actions-changed', refreshActions)
    return () => {
      actionTriggerAlive.current = false
      automaticTriggerIds.current.clear()
      triggerOperationChecks.current.clear()
      triggerPromptsRef.current = []
      useGit.getState().setUpdatePreparationActivity(0, 0)
      window.removeEventListener('gitgt:actions-changed', refreshActions)
      for (const finish of [...triggerIdleWaiters.current]) finish()
    }
  }, [loadActions])
  useEffect(() => {
    const handleOperation = (event: Event) => {
      const operation = (event as CustomEvent<GitActionOperation>).detail
      if (!operation || operation.root !== root || !operation.id) return
      const processed = processedTriggerOperations.current
      if (processed.has(operation.id)) return
      if (processed.size >= 128) {
        const oldest = processed.values().next().value
        if (oldest) processed.delete(oldest)
      }
      processed.add(operation.id)
      triggerOperationChecks.current.add(operation.id)
      updatePreparationActivity()
      void (async () => {
        try {
          const [config, projectKey] = await Promise.all([
            api.gitActions(),
            gitActionProjectKey(projectRoot),
          ])
          if (!actionTriggerAlive.current) return
          updateActions(config)
          for (const action of config.actions) {
            const matchedBranches = matchingGitActionBranches(action, projectKey, operation)
            if (!matchedBranches.length || !action.trigger?.enabled) continue
            const prompt: GitActionTriggerPrompt = {
              id: `${operation.id}:${action.id}`,
              action,
              condition: operation.condition,
              branches: matchedBranches,
              showOutput: action.showOutput ?? config.showOutput,
              deadline: 0,
            }
            if (action.trigger.autoRun) queueTriggeredAction(prompt)
            else enqueueTriggerPrompt(prompt)
          }
        } finally {
          if (actionTriggerAlive.current) {
            triggerOperationChecks.current.delete(operation.id)
            updatePreparationActivity()
          }
        }
      })().catch((error) => {
        if (actionTriggerAlive.current) reportGitError(error, root, t('git.actions.title'))
      })
    }
    window.addEventListener(gitActionOperationEvent, handleOperation)
    return () => window.removeEventListener(gitActionOperationEvent, handleOperation)
  }, [
    enqueueTriggerPrompt,
    projectRoot,
    queueTriggeredAction,
    root,
    t,
    updateActions,
    updatePreparationActivity,
  ])
  useEffect(() => {
    if (!triggerPrompts.length) return
    const active = triggerPrompts[0]
    if (!active?.deadline) return
    let timeout: number
    const expire = () => {
      const current = triggerPromptsRef.current[0]
      if (current?.id !== active.id) return
      const remaining = current.deadline - Date.now()
      if (remaining > 0) {
        timeout = window.setTimeout(expire, remaining)
        return
      }
      removeTriggerPrompt(active.id)
    }
    timeout = window.setTimeout(expire, Math.max(0, active.deadline - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [removeTriggerPrompt, triggerPrompts])
  const [actionMenu, setActionMenu] = useState<{
      x: number
      y: number
      anchor: HTMLElement
    } | null>(null),
    [branchMenu, setBranchMenu] = useState<{
      branch: GitBranch
      x: number
      y: number
      keyboardOpened?: boolean
      returnFocus?: HTMLElement
    } | null>(null),
    [resetMenu, setResetMenu] = useState<{ x: number; y: number; anchor: HTMLElement } | null>(null)
  const openBranchContextMenu = (
    branch: GitBranch,
    trigger: HTMLElement,
    keyboardOpened: boolean,
    position?: { x: number; y: number },
  ) => {
    const rect = trigger.getBoundingClientRect()
    setBranchMenu({
      branch,
      x: position?.x ?? (keyboardOpened ? rect.right : rect.left),
      y: position?.y ?? rect.top,
      keyboardOpened,
      returnFocus: keyboardOpened ? trigger : undefined,
    })
  }
  const closeBranchContextMenu = () => {
    const target = branchMenu?.keyboardOpened ? branchMenu.returnFocus : undefined
    setBranchMenu(null)
    if (target?.isConnected) target.focus({ preventScroll: true })
  }
  const container = useRef<HTMLDivElement>(null),
    changed = Boolean(
      status &&
      status.changes.length +
        status.untracked.length +
        status.staged.length +
        status.conflicts.length,
    )
  useEffect(() => {
    let alive = true,
      stops: UnlistenFn[] = [],
      activeWindow = isWindowForeground(),
      pendingRefresh = false,
      pendingStashes = false,
      pendingEdit = false,
      initialVisibility = true
    const git = useGit.getState()
    const fetchIfDue = () => {
      if (alive && activeWindow) void fetchRepositoryIfDue(root)
    }
    void Promise.all([
      git.refresh(root, true),
      git.loadBranches(root, true),
      git.loadIdentity(root),
      git.loadPreferences(),
      git.loadProjectPreferences(root),
    ]).then(fetchIfDue)
    const refresh = () => {
      void git.refresh(root, true)
      void git.loadBranches(root, true)
    }
    const config = () =>
      Promise.all([
        git.loadPreferences(true),
        git.loadProjectPreferences(root, true),
        git.loadIdentity(root, true),
      ])
    const refreshWhenActive = (stashes = false) => {
      if (!activeWindow) {
        pendingRefresh = true
        pendingStashes ||= stashes
        return
      }
      if (stashes) setStashRevision((value) => value + 1)
      refresh()
      void git.loadIdentity(root, true)
    }
    const historyEvent = (event: Event) => {
        const target = (event as CustomEvent<{ root: string }>).detail?.root
        if (!target || target === root) navigate('history')
      },
      filesEvent = () => {
        if (
          (useGit.getState().projectPreferences[root] ?? useGit.getState().preferences).autoRefresh
        )
          refreshWhenActive()
      }
    // An explicitly saved editor file updates its repository even with auto-refresh off.
    void listen<string>('gitgt:repository-changed', ({ payload }) => {
      if (!alive || payload !== root) return
      if (activeWindow) refreshEditedWorktree(root)
      else pendingEdit = true
    })
      .then((stop) => {
        if (alive) stops.push(stop)
        else stop()
      })
      .catch(() => {})
    void listen('git:refs-changed', () => {
      if (alive) {
        refreshWhenActive(true)
      }
    })
      .then((stop) => {
        if (alive) stops.push(stop)
        else stop()
      })
      .catch(() => {})
    void listen('git:config-changed', () => {
      if (alive && activeWindow) void config()
    })
      .then((stop) => {
        if (alive) stops.push(stop)
        else stop()
      })
      .catch(() => {})
    const stopVisibility = observeWindowForeground((active) => {
      activeWindow = active
      if (initialVisibility) {
        initialVisibility = false
        return
      }
      if (!active || !alive) return
      void config().then(fetchIfDue)
      if (pendingEdit) {
        pendingEdit = false
        refreshEditedWorktree(root)
      }
      if (pendingRefresh) {
        if (pendingStashes) setStashRevision((value) => value + 1)
        pendingRefresh = false
        pendingStashes = false
        refresh()
      }
    })
    window.addEventListener('git:open-history', historyEvent)
    window.addEventListener('gitgt:repository-changed', filesEvent)
    return () => {
      alive = false
      for (const stop of stops) stop()
      stopVisibility()
      window.removeEventListener('git:open-history', historyEvent)
      window.removeEventListener('gitgt:repository-changed', filesEvent)
    }
  }, [root, navigate])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined,
      alive = true,
      reading = false,
      activeWindow = isWindowForeground()
    const schedule = () => {
      clearTimeout(timer)
      if (alive && activeWindow)
        timer = setTimeout(
          refresh,
          (autoRefresh ? refreshInterval : Math.max(180, refreshInterval)) * 1000,
        )
    }
    const refresh = async () => {
      if (!alive || reading || !activeWindow || !canRefreshInBackground(root)) {
        schedule()
        return
      }
      reading = true
      const refreshed = await fetchRepositoryIfDue(root)
      if (!refreshed && alive && activeWindow && canRefreshInBackground(root))
        await Promise.allSettled([
          autoRefresh ? useGit.getState().refresh(root, true) : Promise.resolve(),
          useGit.getState().loadBranches(root, true),
        ])
      reading = false
      schedule()
    }
    const stopVisibility = observeWindowForeground((active) => {
      activeWindow = active
      clearTimeout(timer)
      if (!reading) schedule()
    })
    return () => {
      alive = false
      clearTimeout(timer)
      stopVisibility()
    }
  }, [root, autoRefresh, refreshInterval])
  useEffect(() => {
    if (!sections.stashes) {
      setStashes([])
      return
    }
    let alive = true
    void api
      .gitStashList(root)
      .then((value) => {
        if (alive) setStashes(value.entries)
      })
      .catch((error) => {
        if (alive) reportGitError(error, root)
      })
    return () => {
      alive = false
    }
  }, [root, sections.stashes, status?.head, stashRevision])
  const [cleanup, setCleanup] = useState<GitCleanupKind | 'organize' | null>(null)
  const [utilityMenu, setUtilityMenu] = useState<{
    x: number
    y: number
    kind: GitCleanupKind
    branchView?: boolean
  } | null>(null)
  const clearLabel = (kind: GitCleanupKind) =>
    t(
      kind === 'stashes'
        ? 'git.clearStash'
        : kind === 'tags'
          ? 'git.clearTags'
          : 'git.clearBranches',
    )
  const showUtility = (event: React.MouseEvent, kind: GitCleanupKind, branchView = false) => {
    event.preventDefault()
    setUtilityMenu({ x: event.clientX, y: event.clientY, kind, branchView })
  }
  const setBranchTreeView = (grouped: boolean) => patchRepositoryView(root, { branchTree: grouped })
  const toggleBranchGroup = (path: string) => {
    setCollapsedBranchGroups((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      if (next.size > 256) next.delete(next.values().next().value!)
      sidebarState.current.collapsedBranchGroups = [...next]
      return next
    })
  }
  const resetPrimary = async () => {
    await useGit.getState().resetAll(root)
  }
  const branchJump = useRef('')
  const cancelBranchJump = useCallback(() => {
    if (branchJump.current) void api.gitCancelRead(branchJump.current).catch(() => {})
    branchJump.current = ''
  }, [])
  useEffect(() => {
    const locate = (event: Event) => {
      if ((event as CustomEvent<{ root: string }>).detail.root !== root) return
      cancelBranchJump()
      navigate('history')
    }
    window.addEventListener('git:graph-jump', locate)
    return () => {
      window.removeEventListener('git:graph-jump', locate)
      cancelBranchJump()
    }
  }, [root, cancelBranchJump, navigate])
  const [refreshing, setRefreshing] = useState(false)
  const refreshQueued = useRef(false)
  const refreshRunning = useRef(false),
    mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const refreshAndFetch = useCallback(async () => {
    if (!mounted.current || useGit.getState().busy) return
    if (refreshRunning.current) {
      refreshQueued.current = true
      return
    }
    refreshRunning.current = true
    setRefreshing(true)
    try {
      // Drain repeated local reads before issuing a single default Fetch.
      do {
        refreshQueued.current = false
        await Promise.allSettled([
          useGit.getState().refresh(root, true),
          useGit.getState().loadBranches(root, true),
          new Promise((resolve) => setTimeout(resolve, 500)),
        ])
      } while (refreshQueued.current && mounted.current)
      if (!mounted.current) return
      setRefreshing(false)
      if (useWorkspace.getState().activeRootId !== root) return
      // Porcelain can stay M/U after an external edit; always reread the preview.
      useTabs.getState().bump(root)
      const git = useGit.getState()
      const preferences = git.projectPreferences[root] ?? git.preferences
      if (preferences.refreshFetchAll && git.statuses[root]?.isRepo && !git.busy)
        await git.fetch(root, 'refresh')
    } finally {
      refreshRunning.current = false
    }
  }, [root])
  useEffect(
    () =>
      publishMascotProject({
        root,
        available: aiEnabled,
        busy,
        refreshing,
        refreshAndFetch: () => void refreshAndFetch(),
      }),
    [root, aiEnabled, busy, refreshing, refreshAndFetch],
  )
  const dialogOwnsProgress = Boolean(
    (actionDialog && actionExecution?.inDialog && actionExecution.root === root) ||
    (tool === 'rescue' && busy === 'branch'),
  )
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('gitgt:operation', {
        detail: dialogOwnsProgress
          ? ''
          : busy
            ? `${gitOperationLabel(busy, t)}…`
            : refreshing
              ? `${t('git.refreshTip')}…`
              : '',
      }),
    )
    return () => {
      window.dispatchEvent(new CustomEvent('gitgt:operation', { detail: '' }))
    }
  }, [busy, dialogOwnsProgress, refreshing, t])
  const remoteButton = useRef<HTMLButtonElement>(null)
  const { toggle: openRemote, menu: remoteMenu, loading: remoteLoading } = useOpenRemote(root)
  const tools = async (action: 'folder' | 'terminal') => {
    try {
      await (action === 'folder' ? api.projectOpenDirectory(root) : api.gitOpenTerminal(root))
    } catch (error) {
      reportGitError(error, root)
    }
  }
  const run = useCallback(
    (action: string, anchor?: HTMLElement) => {
      const git = useGit.getState(),
        current = git.statuses[root]
      if (action === 'files' || action === 'commit') {
        navigate('files')
        return
      }
      if (action === 'history') {
        navigate('history')
        return
      }
      if (action === 'git-settings') {
        setSettings(true)
        return
      }
      if (action === 'command-history') {
        setCommandHistory(true)
        return
      }
      if (git.busy) return
      switch (action) {
        case 'pull':
          if (!current?.operation) setPullDialog(true)
          break
        case 'push':
          setRepositoryDialog('push')
          break
        case 'fetch':
          setFetchDialog(true)
          break
        case 'branch':
          if (current?.head) setRepositoryDialog('branches')
          break
        case 'stash':
          setWorkflow({ kind: 'stash', root, current: current?.branch ?? '' })
          break
        case 'clear-stash':
          setCleanup('stashes')
          break
        case 'clear-tags':
          setCleanup('tags')
          break
        case 'sync-tags':
          if (current?.isRepo) setTagSync(true)
          break
        case 'clear-branches':
          setCleanup('branches')
          break
        case 'undo':
          void git.undoLastCommit(root)
          break
        case 'apply-stash':
        case 'pop':
          void applyPreviousStash(root)
          break
        case 'reset-all':
        case 'reset':
          void resetPrimary()
          break
        case 'refresh':
          void refreshAndFetch()
          break
        case 'tag':
          if (current?.head) setTags('manage')
          break
        case 'worktree':
          onWorktree(
            anchor ??
              container.current?.querySelector<HTMLElement>('[data-git-action="worktree"]') ??
              undefined,
          )
          break
        case 'rescue':
          if (current?.head) setTool('rescue')
          break
        case 'recover':
          if (current?.head && !current.operation)
            void (async () => {
              if (
                await useUi.getState().confirm({
                  title: t('git.rebase.recover'),
                  message: t('git.rebase.recover'),
                  danger: true,
                })
              )
                await branchMutation(
                  root,
                  'recover',
                  () =>
                    api.gitHistoryAction(root, {
                      action: 'recover',
                      sha: current.head,
                      expectedHead: current.head,
                    }),
                  true,
                )
            })()
          break
        case 'continue':
          if (current?.operation && !current.conflicts.length) void git.continueOperation(root, '')
          break
        case 'abort':
          if (current?.operation) void git.abortOperation(root)
          break
        case 'skip':
          if (current?.operation?.canSkip) void git.skipOperation(root)
          break
        case 'conflicts':
          navigate('files')
          break
        case 'resolve-ours':
        case 'resolve-theirs':
        case 'resolve-both':
          if (current?.conflicts.length) {
            const strategy = action.slice('resolve-'.length) as 'ours' | 'theirs' | 'both'
            navigate('files')
            void (async () => {
              if (
                current.operation?.kind === 'rebase' &&
                !(await useUi.getState().confirm({
                  title: t('git.resolveConflictTitle'),
                  message: t('git.conflictRebaseSides'),
                }))
              )
                return
              await branchMutation(
                root,
                'resolve-conflict',
                async () => {
                  for (const file of current.conflicts)
                    await api.gitResolveConflict(root, file.path, strategy)
                },
                true,
              )
            })()
          }
          break
        case 'repair':
          setRepair(true)
          break
        case 'flow':
        case 'lfs':
          setTool(action)
          break
        case 'mark-resolved':
          if (current?.conflicts.length)
            void git.markResolved(
              root,
              current.conflicts.map((file) => file.path),
            )
          break
        case 'remote':
          if (remoteButton.current) openRemote(remoteButton.current)
          break
        case 'folder':
          void tools('folder')
          break
        case 'terminal':
          void tools('terminal')
          break
      }
    },
    [root, navigate, onWorktree, refreshAndFetch, openRemote],
  )
  useEffect(() => {
    const event = (event: Event) => run((event as CustomEvent<string>).detail)
    window.addEventListener('gitgt:git-action', event)
    return () => window.removeEventListener('gitgt:git-action', event)
  }, [run])
  const focusBranch = async (branch: GitBranch) => {
    cancelBranchJump()
    const id = `branch-tip:${crypto.randomUUID()}`
    branchJump.current = id
    navigate('history')
    previewGitBranch(root, branch.name, branch.kind)
    try {
      const sha = await api.gitBranchTip(
        root,
        branch.name,
        id,
        branch.kind === 'remote' ? 'remote' : undefined,
      )
      if (branchJump.current !== id) return
      branchJump.current = ''
      jumpToGitCommit(root, sha, false, { name: branch.name, kind: branch.kind })
    } catch (error) {
      if (branchJump.current === id) reportGitError(error, root)
    } finally {
      if (branchJump.current === id) branchJump.current = ''
    }
  }
  const checkout = async (branch: GitBranch, fromSidebar = false, skipConfirmation = false) => {
    if (branch.current || busy) return
    if (
      (!fromSidebar || branch.kind !== 'local') &&
      !skipConfirmation &&
      !(await useUi.getState().confirm({
        title: t('git.checkoutBranch'),
        message: branch.name,
      }))
    )
      return
    const changed = await checkoutBranch(root, branch)
    if (changed && !fromSidebar) setBranchPicker(null)
  }
  const branchItems = (branch: GitBranch, fromSidebar = false): MenuItem[] =>
    branchContextMenuItems({
      branch,
      busy: Boolean(busy),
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
            onClick: (target) =>
              reviewAi(
                root,
                {
                  kind: 'branch',
                  revision: `refs/${target.kind === 'local' ? 'heads' : 'remotes'}/${target.name}`,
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
        pull: t('git.graph.pullLabel'),
        delete: t('git.deleteBranch'),
      },
      showFetch: true,
      showPull: true,
      comparison: comparison.branchItem(
        branch,
        branches?.detached ? undefined : branches?.current,
        status?.head,
      ),
      onJump: (target) => void focusBranch(target),
      onCheckout: (target) => void checkout(target, fromSidebar),
      onCheckoutAs: (target) =>
        setWorkflow({
          kind: 'checkoutAs',
          root,
          current: status?.branch ?? '',
          branch: target,
        }),
      onCopy: (target) => void copyText(target.name, t('git.copyBranchName')),
      onUpstream: (branch) =>
        setWorkflow({ kind: 'upstream', root, current: status?.branch ?? '', branch }),
      onRename: (target) =>
        setWorkflow({
          kind: 'rename',
          root,
          current: status?.branch ?? '',
          branch: target,
        }),
      onMerge: (target) =>
        setWorkflow({
          kind: 'merge',
          root,
          current: status?.branch ?? '',
          branch: target,
        }),
      onRebase: (target) =>
        setWorkflow({
          kind: 'rebase',
          root,
          current: status?.branch ?? '',
          branch: target,
        }),
      onFetch: (target) =>
        void useGit.getState().fetchBranch(root, { name: target.name, kind: target.kind }),
      onPull: (target) =>
        void useGit.getState().pullBranch(root, { name: target.name, kind: target.kind }),
      onDelete: (target) =>
        setWorkflow({
          kind: 'delete',
          root,
          current: status?.branch ?? '',
          branch: target,
        }),
    })
  const toolbar: { action: string; icon: IconName; label: string }[] = [
    { action: 'commit', icon: 'plus', label: t('git.graph.commitLabel') },
    {
      action: 'pull',
      icon: 'git-pull',
      label: t('git.graph.pullLabel'),
    },
    {
      action: 'push',
      icon: 'git-push',
      label: t('git.graph.pushLabel'),
    },
    {
      action: 'fetch',
      icon: 'git-fetch',
      label: t('git.graph.fetchLabel'),
    },
    {
      action: 'branch',
      icon: 'git',
      label: t('git.graph.branchLabel'),
    },
    {
      action: 'stash',
      icon: 'git-stash',
      label: t('git.graph.stashLabel'),
    },
    {
      action: 'reset',
      icon: 'rotate-ccw',
      label: t('git.graph.resetLabel'),
    },
    {
      action: 'refresh',
      icon: 'refresh',
      label: t('git.graph.refreshLabel'),
    },
    {
      action: 'tag',
      icon: 'git-tag',
      label: t('git.graph.tagLabel'),
    },
    {
      action: 'worktree',
      icon: 'structure',
      label: t('git.worktree'),
    },
  ]
  useEffect(() => {
    const labels = Object.fromEntries([
      ['commit', t('git.graph.commitLabel')],
      ['pull', t('git.graph.pullLabel')],
      ['push', t('git.graph.pushLabel')],
      ['fetch', t('git.graph.fetchLabel')],
      ['branch', t('git.graph.branchLabel')],
      ['stash', t('git.graph.stashLabel')],
      ['reset', t('git.resetAll')],
      ['reset_all', t('git.resetAll')],
      ['undo_commit', t('git.undoLastCommit')],
      ['apply_stash', t('git.stash.previous')],
      ['clear_stash', t('git.clearStash')],
      ['clear_tags', t('git.clearTags')],
      ['sync_tags', t('git.tags.sync')],
      ['clear_branches', t('git.clearBranches')],
      ['tag', t('git.graph.tagLabel')],
      ['worktree', t('git.worktree')],
      ['refresh', t('git.graph.refreshLabel')],
      ['git_settings', t('git.settings.title')],
      ['continue', t('git.menu.continue')],
      ['skip', t('git.menu.skip')],
      ['abort', t('git.menu.abort')],
      ['conflicts', t('git.menu.conflicts')],
      ['resolve_ours', t('git.resolveAllCurrent')],
      ['resolve_theirs', t('git.resolveAllIncoming')],
      ['resolve_both', t('git.resolveAllBoth')],
      ['repair', t('git.repair.title')],
      ['rescue', t('找回旧提交')],
      ['flow', t('Git-flow 向导')],
      ['lfs', 'Git LFS'],
      ['mark_resolved', t('git.markResolved')],
      ['recover', t('git.rebase.recover')],
      ['command_history', t('git.commandHistory.title')],
    ])
    const enabled = Object.fromEntries(
      [
        'commit',
        'pull',
        'push',
        'fetch',
        'branch',
        'stash',
        'reset',
        'reset-all',
        'undo',
        'apply-stash',
        'clear-stash',
        'clear-tags',
        'sync-tags',
        'clear-branches',
        'tag',
        'refresh',
        'continue',
        'skip',
        'abort',
        'conflicts',
        'resolve-ours',
        'resolve-theirs',
        'resolve-both',
        'worktree',
        'repair',
        'flow',
        'lfs',
        'mark-resolved',
        'rescue',
        'recover',
        'git-settings',
        'command-history',
      ].map((id) => [
        `${id === 'worktree' ? 'shell' : 'git'}:${id}`,
        gitActionEnabled(id, status, busy, changed),
      ]),
    )
    window.dispatchEvent(new CustomEvent('gitgt:menu-state', { detail: { root, labels, enabled } }))
  }, [
    root,
    busy,
    status?.isRepo,
    status?.head,
    status?.operation,
    status?.conflicts.length,
    changed,
    t,
  ])
  useEffect(
    () => () => {
      window.dispatchEvent(
        new CustomEvent('gitgt:menu-state', { detail: { root, labels: {}, enabled: {} } }),
      )
    },
    [root],
  )
  const section = (
    kind: 'branches' | 'stashes' | 'submodules' | 'subtrees',
    icon: IconName,
    label: string,
  ) =>
    kind === 'branches' ? (
      <div
        className="mt-4 flex h-8 w-full items-center gap-1 px-2 text-xs font-semibold text-muted hover:text-fg"
        onContextMenu={(event) => showUtility(event, 'branches', true)}
      >
        <button
          className="flex h-full min-w-0 flex-1 items-center gap-2 px-1 text-left"
          aria-expanded={sections.branches}
          onClick={() => setSections((current) => ({ ...current, branches: !current.branches }))}
        >
          <Icon name={icon} size={15} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
        </button>
        <button
          type="button"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          aria-label={t(
            branchTreeView
              ? 'git.sidebar.switchToFlatBranches'
              : 'git.sidebar.switchToGroupedBranches',
          )}
          aria-pressed={branchTreeView}
          title={t(branchTreeView ? 'git.sidebar.groupedBranches' : 'git.sidebar.flatBranches')}
          onClick={() => setBranchTreeView(!branchTreeView)}
        >
          <Icon name={branchTreeView ? 'folder-tree' : 'list'} size={14} />
        </button>
        <button
          type="button"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          aria-label={t(
            sections.branches ? 'git.sidebar.collapseBranches' : 'git.sidebar.expandBranches',
          )}
          aria-expanded={sections.branches}
          title={t(
            sections.branches ? 'git.sidebar.collapseBranches' : 'git.sidebar.expandBranches',
          )}
          onClick={() => setSections((current) => ({ ...current, branches: !current.branches }))}
        >
          <Icon name={sections.branches ? 'chevron-down' : 'chevron-right'} size={11} />
        </button>
      </div>
    ) : (
      <button
        className="mt-4 flex h-8 w-full items-center gap-2 px-3 text-left text-xs font-semibold text-muted hover:text-fg"
        onContextMenu={(event) => {
          if (kind === 'stashes') showUtility(event, 'stashes')
        }}
        aria-expanded={sections[kind]}
        onClick={() => setSections((current) => ({ ...current, [kind]: !current[kind] }))}
      >
        <Icon name={icon} size={15} />
        <span className="flex-1">{label}</span>
        <Icon name={sections[kind] ? 'chevron-down' : 'chevron-right'} size={11} />
      </button>
    )
  return (
    <div lang={locale} className="git-workspace flex h-full min-h-0 flex-col" ref={container}>
      <FileIconSprite />
      <div
        className="git-toolbar flex h-[64px] shrink-0 items-center gap-1 overflow-x-auto border-b border-line-soft bg-panel px-3"
        role="toolbar"
        aria-label={name}
      >
        {toolbar
          .filter((item) => !isWorktree || item.action !== 'worktree')
          .map((item, index) => (
            <button
              key={item.action}
              data-git-action={item.action}
              className={`git-toolbar-action ${index === 1 || index === 4 || index === 9 ? 'git-toolbar-section-start' : ''} ${item.action === 'commit' && page === 'files' ? 'bg-row-selected text-accent' : ''}`}
              title={item.label}
              aria-label={item.label}
              aria-pressed={item.action === 'commit' ? page === 'files' : undefined}
              disabled={!gitActionEnabled(item.action, status, busy, changed)}
              onClick={(event) => {
                if (item.action === 'reset') {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setResetMenu({ x: rect.left, y: rect.bottom + 4, anchor: event.currentTarget })
                } else run(item.action, event.currentTarget)
              }}
            >
              <Icon
                name={item.icon}
                size={20}
                className={item.action === 'refresh' && refreshing ? 'animate-spin' : ''}
              />
              <span>{item.label}</span>
              {item.action === 'commit' && changed ? (
                <span className="git-toolbar-badge absolute right-1 top-0 min-w-4 rounded bg-accent px-1 text-center text-2xs text-accent-fg">
                  {(status?.changes.length ?? 0) +
                    (status?.untracked.length ?? 0) +
                    (status?.staged.length ?? 0) +
                    (status?.conflicts.length ?? 0)}
                </span>
              ) : null}
            </button>
          ))}
        <div className="git-toolbar-extra ml-auto flex shrink-0 items-center gap-1 pl-6">
          <button
            ref={actionButtonRef}
            type="button"
            className="git-toolbar-action cursor-pointer disabled:cursor-not-allowed"
            disabled={Boolean(actionExecution)}
            aria-busy={Boolean(actionExecution)}
            aria-label={
              actionExecution
                ? t('git.actions.runningTooltip', { name: actionExecution.name })
                : t('git.actions.title')
            }
            data-tip={
              actionExecution
                ? t('git.actions.runningTooltip', { name: actionExecution.name })
                : t('git.actions.title')
            }
            title={
              actionExecution
                ? t('git.actions.runningTooltip', { name: actionExecution.name })
                : t('git.actions.title')
            }
            onClick={(event) => {
              const anchor = event.currentTarget
              const rect = anchor.getBoundingClientRect()
              void loadActions(true)
                .then(() => setActionMenu({ x: rect.left, y: rect.bottom + 4, anchor }))
                .catch((error) => reportGitError(error, root))
            }}
          >
            <Icon
              name={actionExecution ? 'spinner' : 'play'}
              size={20}
              className={`text-accent ${actionExecution ? 'animate-spin' : ''}`}
            />
            <span>{t('git.actions.title')}</span>
          </button>
          <button
            ref={remoteButton}
            type="button"
            data-git-action="remote"
            className="git-toolbar-action"
            title={t('git.openRemote')}
            aria-label={t('git.openRemote')}
            aria-busy={remoteLoading}
            aria-expanded={Boolean(remoteMenu)}
            onClick={(event) => openRemote(event.currentTarget)}
          >
            <Icon name="repository" size={20} />
            <span>{t('git.toolbar.remote')}</span>
          </button>
          {remoteMenu}
          {[
            { action: 'folder', icon: 'folder-open' as const, label: t('git.graph.openGitFolder') },
            {
              action: 'terminal',
              icon: 'terminal' as const,
              label: t('git.graph.openGitTerminal'),
            },
          ].map((item) => (
            <button
              key={item.action}
              data-git-action={item.action}
              className="git-toolbar-action"
              title={item.label}
              aria-label={item.label}
              onClick={() => void tools(item.action as 'folder' | 'terminal')}
            >
              <Icon
                name={item.icon}
                size={20}
                className={item.action === 'refresh' && refreshing ? 'animate-spin' : ''}
              />
              <span>{t(`git.toolbar.${item.action}`)}</span>
            </button>
          ))}
          <button
            className="git-toolbar-action"
            aria-label={t('git.settings.title')}
            title={t('git.settings.title')}
            onClick={() => setSettings(true)}
            onContextMenu={(event) => {
              event.preventDefault()
              onSettings()
            }}
          >
            <Icon name="settings" size={20} />
            <span>{t('git.toolbar.settings')}</span>
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <aside
          className="flex min-h-0 shrink-0 flex-col border-r border-line-soft bg-panel"
          style={{ width: sidebarWidth }}
          aria-label={name}
        >
          <div
            ref={sidebarScroll}
            className="min-h-0 flex-1 overflow-auto pb-3"
            onScroll={(event) => {
              sidebarState.current.scroll = event.currentTarget.scrollTop
            }}
          >
            <div className="flex h-10 items-center gap-2 px-3 text-xs font-semibold text-muted">
              <Icon name="monitor" size={16} />
              {t('git.workspace')}
            </div>
            {[
              { id: 'files' as const, icon: 'files' as const, label: t('git.fileStatus') },
              { id: 'history' as const, icon: 'git-graph' as const, label: t('git.history') },
            ].map((item) => (
              <button
                key={item.id}
                className={`mx-2 flex h-8 w-[calc(100%-16px)] items-center gap-2 rounded px-3 text-left text-xs ${page === item.id ? 'bg-row-selected text-fg' : 'text-muted hover:bg-hover hover:text-fg'}`}
                aria-current={page === item.id ? 'page' : undefined}
                onClick={() => navigate(item.id)}
              >
                <Icon name={item.icon} size={14} />
                {item.label}
              </button>
            ))}
            {section('branches', 'git', t('git.branches'))}
            {sections.branches &&
            status?.head &&
            (branches?.detached || status.branch === '(detached)' || !status.branch) ? (
              <button
                className="flex h-7 w-full items-center gap-2 px-5 text-left text-xs font-semibold text-fg"
                aria-current="true"
                title={`HEAD ${status.head}`}
                onClick={() => jumpToGitCommit(root, status.head)}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>HEAD</span>
              </button>
            ) : null}
            {sections.branches ? (
              <VirtualList
                count={branchRows.length}
                scrollParent={sidebarScroll}
                onScroll={(top) => {
                  sidebarState.current.branchScroll = top
                }}
                rowHeight={28}
                selectedIndex={branchRows.findIndex(
                  (row) => row.kind === 'branch' && row.branch.current,
                )}
                label={t('git.branches')}
              >
                {(index) => {
                  const row = branchRows[index]
                  if (row.kind === 'group') {
                    const collapsed = collapsedBranchGroups.has(row.path)
                    return (
                      <button
                        key={`group:${row.path}`}
                        className="flex h-7 w-full items-center gap-1.5 truncate text-left text-xs font-medium text-muted hover:bg-hover hover:text-fg"
                        style={{ paddingLeft: `${12 + row.depth * 14}px`, paddingRight: 12 }}
                        aria-expanded={!collapsed}
                        title={row.path}
                        onClick={() => toggleBranchGroup(row.path)}
                        onContextMenu={(event) => event.preventDefault()}
                      >
                        <Icon
                          name={collapsed ? 'chevron-right' : 'chevron-down'}
                          size={11}
                          className="shrink-0"
                        />
                        <Icon
                          name={collapsed ? 'folder' : 'folder-open'}
                          size={14}
                          className="shrink-0 text-fg-emphasis-light"
                        />
                        <span className="min-w-0 truncate">{row.label}</span>
                      </button>
                    )
                  }
                  const branch = row.branch
                  const usedByWorktree =
                    branch.name !== (branches?.current ?? status?.branch) &&
                    worktreeBranches?.has(branch.name) === true
                  return (
                    <div
                      key={`${branch.kind}:${branch.name}`}
                      className={`flex h-7 w-full items-center gap-2 pr-3 text-xs ${branch.current ? 'font-semibold text-fg' : 'text-muted hover:bg-hover hover:text-fg'}`}
                    >
                      <button
                        data-branch-ref={`${branch.kind}:${branch.name}`}
                        className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                        style={{ paddingLeft: `${20 + row.depth * 14}px` }}
                        title={
                          usedByWorktree
                            ? `${branch.name} · ${t('git.repo.usedByWorktree')}`
                            : branch.name
                        }
                        onClick={() => void focusBranch(branch)}
                        onDoubleClick={() => void checkout(branch, true)}
                        onKeyDown={(event) => {
                          if (event.key !== 'ArrowLeft') return
                          event.preventDefault()
                          event.stopPropagation()
                          openBranchContextMenu(branch, event.currentTarget, true)
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault()
                          openBranchContextMenu(branch, event.currentTarget, false, {
                            x: event.clientX,
                            y: event.clientY,
                          })
                        }}
                      >
                        {usedByWorktree ? (
                          <Icon
                            name="git"
                            size={12}
                            className="shrink-0 text-warning"
                            aria-hidden="true"
                          />
                        ) : (
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${branch.current ? 'bg-accent' : 'bg-transparent'}`}
                          />
                        )}
                        <span className="min-w-0 flex-1 truncate">{row.label}</span>
                      </button>
                      {branch.kind === 'local' && !!(branch.ahead || branch.behind) && (
                        <GitTrackingBadges
                          key={`${root}:${branch.sha}:${branch.upstream}:${branch.ahead}:${branch.behind}`}
                          root={root}
                          branch={branch}
                        />
                      )}
                    </div>
                  )
                }}
              </VirtualList>
            ) : null}
            <button
              className="mt-4 flex h-8 w-full items-center gap-2 px-3 text-left text-xs font-semibold text-muted hover:text-fg"
              aria-haspopup="dialog"
              onContextMenu={(event) => showUtility(event, 'branches')}
              onClick={(event) => {
                branchTrigger.current = event.currentTarget
                setBranchPicker('all')
              }}
            >
              <Icon name="git" size={15} />
              {t('git.allBranches')}
            </button>
            <button
              className="flex h-8 w-full items-center gap-2 px-3 text-left text-xs font-semibold text-muted hover:bg-hover hover:text-fg"
              aria-label={t('git.tags.title')}
              disabled={!status?.head}
              onContextMenu={(event) => showUtility(event, 'tags')}
              onClick={() => setTags('browse')}
            >
              <Icon name="git-tag" size={15} />
              {t('git.tags.title')}
            </button>
            {section('stashes', 'git-stash', t('git.stashes'))}
            {sections.stashes ? (
              <VirtualList
                count={stashes.length}
                scrollParent={sidebarScroll}
                onScroll={(top) => {
                  sidebarState.current.stashScroll = top
                }}
                rowHeight={28}
                label={t('git.stashes')}
              >
                {(index) => {
                  const stash = stashes[index]
                  return (
                    <button
                      key={stash.sha}
                      className="flex h-7 w-full items-center gap-2 px-5 text-left text-xs text-muted hover:bg-hover"
                      title={stash.message}
                      onClick={() => openStashBrowser(stash.sha)}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        setStashMenu({ x: event.clientX, y: event.clientY, entry: stash })
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">{stash.message}</span>
                    </button>
                  )
                }}
              </VirtualList>
            ) : null}
            {section('submodules', 'submodule', t('git.submodules'))}
            {sections.submodules ? (
              <Suspense fallback={null}>
                <GitNestedPanel root={root} kind="submodule" scrollParent={sidebarScroll} />
              </Suspense>
            ) : null}
            {section('subtrees', 'subtree', t('git.subtrees'))}
            {sections.subtrees ? (
              <Suspense fallback={null}>
                <GitNestedPanel root={root} kind="subtree" scrollParent={sidebarScroll} />
              </Suspense>
            ) : null}
          </div>
        </aside>
        <Splitter
          direction="v"
          tone="editor"
          onDrag={(delta) =>
            setSidebarWidth((value) => Math.max(170, Math.min(400, value + delta)))
          }
        />
        <div data-git-content className="relative min-h-0 min-w-0 flex-1">
          {status?.isRepo === false ? (
            <div className="p-6 text-sm text-muted">{t('git.notRepo')}</div>
          ) : page === 'files' ? (
            <GitFilesPage root={root} />
          ) : (
            <GitGraphView root={root} hideToolbar />
          )}
        </div>
      </div>
      <div className="relative flex h-6 shrink-0 items-center gap-3 border-t border-line-soft bg-panel pl-3 pr-1 text-2xs text-muted">
        {aiEnabled && (
          <Suspense fallback={null}>
            <AiHost
              key={root}
              root={root}
              name={name}
              navigation={{
                open: run,
                branch: focusBranch,
                integrate: (kind, branch, current) => setWorkflow({ kind, root, current, branch }),
              }}
            />
          </Suspense>
        )}
        <button
          type="button"
          aria-label={t('git.commandHistory.title')}
          data-tip={t('git.commandHistory.title')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-accent hover:bg-hover hover:text-accent"
          onClick={() => setCommandHistory(true)}
        >
          <Icon name="terminal-panel" size={12} />
        </button>
        <button
          className="flex h-full min-w-0 items-center gap-1.5 rounded px-1 hover:bg-hover hover:text-fg"
          aria-label={t('branch.searchPlaceholder')}
          data-tip={status?.branch ?? name}
          onContextMenu={(event) => showUtility(event, 'branches')}
          aria-haspopup="dialog"
          onClick={(event) => {
            branchTrigger.current = event.currentTarget
            setBranchPicker('all')
          }}
        >
          <Icon name="git" size={12} />
          <span className="truncate text-fg">{status?.branch ?? name}</span>
          <Icon name="chevron-down" size={10} />
        </button>{' '}
        <button
          aria-label={t('git.syncBranch')}
          data-tip={t('git.syncBranch')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover"
          disabled={Boolean(busy) || !status?.isRepo}
          onClick={() => void useGit.getState().fetch(root)}
        >
          <Icon name="refresh" size={12} className={busy === 'fetch' ? 'animate-spin' : ''} />
        </button>
        <button
          aria-label={t('git.tags.title')}
          data-tip={t('git.tags.title')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
          onContextMenu={(event) => showUtility(event, 'tags')}
          onClick={() => setTags('browse')}
        >
          <Icon name="git-tag" size={12} />
        </button>
        <button
          aria-label={t('git.stashes')}
          data-tip={t('git.stashes')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
          onContextMenu={(event) => showUtility(event, 'stashes')}
          onClick={() => openStashBrowser()}
        >
          <Icon name="git-stash" size={12} />
        </button>
        {editorEnabled && (
          <>
            <button
              type="button"
              data-manual-compare=""
              aria-label={t('手动文本对比')}
              data-tip={t('手动文本对比')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
            >
              <Icon name="split-right" size={12} />
            </button>
            <button
              type="button"
              data-edit-file=""
              aria-label={t('编辑文件')}
              data-tip={t('编辑文件')}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
            >
              <Icon name="edit" size={12} />
            </button>
          </>
        )}
        <div className="ml-auto flex min-w-0 items-center gap-1">
          <button
            type="button"
            data-project-path
            aria-label={root}
            data-tip={root}
            className="min-w-0 max-w-[41vw] shrink cursor-pointer select-text truncate text-right text-xs text-fg"
            title={root}
            onClick={onOpenRepositoryList}
          >
            {root}
          </button>
          <button
            aria-label={t('git.copyProjectPath')}
            data-tip={t('git.copyProjectPath')}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover hover:text-fg"
            onClick={() => void copyText(root)}
          >
            <Icon name="copy" size={12} />
          </button>
        </div>
      </div>
      {branchPicker ? (
        <BranchMenu
          inactive={!!comparison.dialog}
          root={root}
          onClose={closeBranchPicker}
          worktreeBranches={worktreeBranches}
          onPick={(branch, skipConfirmation) => void checkout(branch, false, skipConfirmation)}
          onLocate={(branch) => void focusBranch(branch)}
          actions={branchItems}
        />
      ) : null}
      {branchMenu ? (
        <ContextMenu
          {...branchMenu}
          items={branchItems(branchMenu.branch, true)}
          dismissOnHorizontalArrow={branchMenu.keyboardOpened}
          focusFirstOnOpen
          onClose={closeBranchContextMenu}
        />
      ) : null}
      {cleanup ? (
        <Suspense fallback={null}>
          <GitCleanupDialog root={root} kind={cleanup} onClose={() => setCleanup(null)} />
        </Suspense>
      ) : null}
      {utilityMenu ? (
        <ContextMenu
          {...utilityMenu}
          items={[
            ...(utilityMenu.kind === 'branches'
              ? [
                  {
                    label: t('分支整理'),
                    disabled: Boolean(busy || !status?.isRepo),
                    onClick: () => setCleanup('organize'),
                  },
                  { type: 'separator' as const },
                ]
              : []),
            ...(utilityMenu.kind === 'branches' && utilityMenu.branchView
              ? [
                  {
                    label: t('git.sidebar.flatBranches'),
                    icon: 'list' as const,
                    checked: !branchTreeView,
                    checkOnly: true,
                    onClick: () => setBranchTreeView(false),
                  },
                  {
                    label: t('git.sidebar.groupBranches'),
                    icon: 'folder-tree' as const,
                    checked: branchTreeView,
                    checkOnly: true,
                    onClick: () => setBranchTreeView(true),
                  },
                  { type: 'separator' as const },
                ]
              : []),
            ...(utilityMenu.kind === 'tags'
              ? [
                  {
                    label: t('git.tags.sync'),
                    icon: 'refresh' as const,
                    disabled: Boolean(busy || !status?.isRepo),
                    onClick: () => setTagSync(true),
                  },
                  { type: 'separator' as const },
                ]
              : []),
            ...(utilityMenu.kind === 'stashes'
              ? [
                  {
                    label: t('git.stash.previous'),
                    disabled: Boolean(busy),
                    onClick: () => void applyPreviousStash(root),
                  },
                ]
              : []),
            {
              label: clearLabel(utilityMenu.kind),
              danger: true,
              disabled: Boolean(busy || !status?.isRepo),
              onClick: () => setCleanup(utilityMenu.kind),
            },
          ]}
          onClose={() => setUtilityMenu(null)}
        />
      ) : null}
      {stashMenu ? (
        <ContextMenu
          x={stashMenu.x}
          y={stashMenu.y}
          items={[
            ...(['apply', 'delete'] as const).map((action) => ({
              label: t(action === 'apply' ? 'git.stash.apply' : 'git.stash.delete'),
              danger: action === 'delete',
              disabled: Boolean(busy),
              onClick: () => {
                void performStashAction(root, stashMenu.entry, action).then((ok) => {
                  if (ok) setStashRevision((value) => value + 1)
                })
              },
            })),
          ]}
          onClose={() => setStashMenu(null)}
        />
      ) : null}
      {resetMenu ? (
        <ContextMenu
          {...resetMenu}
          items={[
            {
              label: t('git.undoLastCommit'),
              onClick: () => void useGit.getState().undoLastCommit(root),
            },
            {
              label: t('git.resetAll'),
              danger: true,
              onClick: () => void useGit.getState().resetAll(root),
            },
          ]}
          onClose={() => setResetMenu(null)}
        />
      ) : null}
      {triggerPrompts[0] ? (
        <GitActionTriggerPopover
          prompt={triggerPrompts[0]}
          anchor={actionButtonRef.current}
          onCancel={() => removeTriggerPrompt(triggerPrompts[0].id)}
          onRun={() => {
            const prompt = triggerPromptsRef.current[0]
            if (!prompt) return
            removeTriggerPrompt(prompt.id)
            if (Date.now() < prompt.deadline) queueTriggeredAction(prompt)
          }}
        />
      ) : null}
      {actionMenu && actions ? (
        <ContextMenu
          {...actionMenu}
          items={[
            ...actions.actions.map((action) => ({
              label: action.name,
              tone: gitActionMenuTone(action.titleColor),
              disabled: Boolean(busy || actionExecution),
              onClick: () =>
                void confirmAndRunGitAction(root, action, actions.showOutput, queueActionOutput),
            })),
            { type: 'separator' },
            {
              label: t('git.actions.edit'),
              icon: 'edit',
              iconTone: 'accent',
              disabled: Boolean(actionExecution),
              onClick: () => setActionDialog({}),
            },
          ]}
          onClose={() => setActionMenu(null)}
        />
      ) : null}
      {actionDialog && actions ? (
        <GitActionsDialog
          root={root}
          projectRoot={projectRoot}
          projects={actionProjects}
          config={actions}
          {...actionDialog}
          onSaved={updateActions}
          onOutputStarted={queueActionOutput}
          onClose={() => setActionDialog(null)}
        />
      ) : null}
      {actionOutputId ? (
        <GitActionResultDialog executionId={actionOutputId} onClose={closeActionOutput} />
      ) : null}
      <WorkspaceEditor key={root} root={root} />
      {pullDialog ? <GitPullDialog root={root} onClose={() => setPullDialog(false)} /> : null}
      {fetchDialog ? (
        <Suspense fallback={null}>
          <GitFetchDialog root={root} onClose={() => setFetchDialog(false)} />
        </Suspense>
      ) : null}
      {repositoryDialog ? (
        <GitRepositoryDialog
          root={root}
          mode={repositoryDialog}
          onClose={() => setRepositoryDialog(null)}
          onChanged={() => void useGit.getState().refresh(root, true)}
        />
      ) : null}
      {workflow ? <GitDialogs dialog={workflow} onClose={() => setWorkflow(null)} /> : null}
      {settings ? <GitSettings root={root} onClose={() => setSettings(false)} /> : null}
      {tags && status ? (
        <GitTagsDialog
          root={root}
          head={status.head}
          browse={tags === 'browse'}
          onChanged={() => void useGit.getState().refresh(root, true)}
          onClose={() => setTags(null)}
        />
      ) : null}
      {tagSync ? (
        <Suspense fallback={null}>
          <GitTagSyncDialog root={root} onClose={() => setTagSync(false)} />
        </Suspense>
      ) : null}
      {stashBrowser ? (
        <GitStashBrowser
          root={root}
          initialSelection={stashBrowserSelection}
          onClose={() => setStashBrowser(false)}
        />
      ) : null}
      {commandHistory ? (
        <GitCommandHistoryDialog root={root} onClose={() => setCommandHistory(false)} />
      ) : null}
      {repair ? <GitRepairDialog root={root} onClose={() => setRepair(false)} /> : null}
      <Suspense fallback={null}>
        {tool === 'flow' ? <GitFlowDialog root={root} onClose={() => setTool(null)} /> : null}
        {tool === 'lfs' ? <GitLfsDialog root={root} onClose={() => setTool(null)} /> : null}
        {tool === 'rescue' && status?.head ? (
          <GitRescueDialog
            key={JSON.stringify([root, status.branch, status.head])}
            root={root}
            status={status}
            branches={localBranches}
            onClose={() => setTool(null)}
          />
        ) : null}
        {fileHistory ? (
          <GitFileHistoryDialog
            key={JSON.stringify([root, fileHistory.rel, fileHistory.revision])}
            root={root}
            {...fileHistory}
            onClose={() => setFileHistory(null)}
          />
        ) : null}
      </Suspense>
      {comparison.dialog}
      <GitShellDialogs />
      <GitErrorDialog />
    </div>
  )
}
