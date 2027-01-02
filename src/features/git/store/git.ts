import { canBatchFile, discardConfirmation } from '../lib/gitFileBatches'
import { sameGitStatus } from '../lib/gitStatusEqual'
import { sameGitBranches } from '../lib/gitBranchesEqual'
import { gitOperationLabel } from '../lib/gitOperationLabel'
import { create, type UseBoundStore, type StoreApi } from 'zustand'
import {
  api,
  errorText,
  errorCode,
  type GitFile,
  type GitStatus,
  type GitBranches,
  type GitIdentity,
  type GitIdentityInfo,
  type GitPreferences,
  type GitFetchSource,
  type GitBranchTarget,
  type GitMergeDialogOptions,
  type GitCommitOptions,
  type GitPushSelection,
} from '../lib/ipc'
import { useWorkspace } from './workspace'
import { useUi } from './ui'
import { useTabs } from './tabs'
import { t } from '../i18n'
import defaults from '../lib/gitPreferenceDefaults.json'
import { forgetGitGraph, jumpToGitCommit } from '../lib/gitGraphState'
import { paramsOf, logGitError, reportGitError } from '../lib/gitErrors'
import { dispatchGitActionOperation, type GitActionOperation } from '../lib/gitActionTriggers'
import type { GitLineSelection } from '../lib/gitLineSelection'
type GitPullSelection = Omit<Parameters<typeof api.gitPullSelection>[1], 'identity'>
function fetchedBranchName(target: GitBranchTarget): string {
  return target.kind === 'local'
    ? target.name
    : target.name.split('/').slice(1).join('/') || target.name
}
type ConfigReads = Partial<Record<'identity' | 'preferences', Promise<void>>>
const globalReads: ConfigReads = {}
const readEpochs = new Map<string, ConfigReads>()
function readEpoch(root: string): ConfigReads {
  const epoch = readEpochs.get(root) ?? {}
  readEpochs.set(root, epoch)
  return epoch
}
const residentReads = new Map<string, Set<string>>()
async function residentRead<T>(
  root: string,
  kind: string,
  call: (id: string) => Promise<T>,
): Promise<T> {
  const id = `resident:${kind}:${crypto.randomUUID()}`
  const reads = residentReads.get(root) ?? new Set<string>()
  residentReads.set(root, reads)
  reads.add(id)
  try {
    return await call(id)
  } finally {
    reads.delete(id)
    if (!reads.size && residentReads.get(root) === reads) residentReads.delete(root)
  }
}
const indexQueues = new Map<string, Promise<void>>(),
  refreshes = new Map<string, Promise<void>>(),
  branchReads = new Map<string, Promise<void>>()
const refreshAgain = new Set<string>(),
  branchesAgain = new Set<string>(),
  branchMutationsInProgress = new Set<string>()
const open = (root: string) => useWorkspace.getState().roots.some((item) => item.id === root)
export function canRefreshInBackground(root: string) {
  const git = useGit.getState()
  return open(root) && !git.busy && !git.isIndexPending(root)
}
export const projectPreferencesPending = (root: string) =>
  Boolean(readEpochs.get(root)?.preferences)
// View mount, settings dialogs and focus changes may read the same config concurrently.
// Share ordinary reads and let only the latest forced read publish its result.
function readConfiguration<T>(
  root: string,
  kind: keyof ConfigReads,
  force: boolean,
  load: () => Promise<T>,
  apply: (value: T) => void,
): Promise<void> {
  const scope = root ? readEpoch(root) : globalReads
  const previous = scope[kind]
  if (!force && previous) return previous
  const current = (): boolean =>
    scope[kind] === pending && (!root || (open(root) && readEpochs.get(root) === scope))
  const pending = load()
    .then((value) => {
      if (current()) apply(value)
    })
    .catch((error) => {
      if (current()) reportGitError(error, root)
    })
    .finally(() => {
      if (scope[kind] === pending) delete scope[kind]
    })
  scope[kind] = pending
  return pending
}
export const commitIdentity = (root: string): GitIdentity | null =>
  useGit.getState().temporaryIdentities[root] ??
  useGit.getState().identities[root]?.effective ??
  null
export const waitForIndexQueue = async (root: string) => {
  await (indexQueues.get(root) ?? Promise.resolve())
}
export async function discardSnapshot(root: string, paths: string[]) {
  try {
    return await api.gitDiscardSnapshot(root, paths)
  } catch (error) {
    reportGitError(error, root)
    return undefined
  }
}
export async function branchMutation(
  root: string,
  action: string,
  run: () => Promise<unknown>,
  bumpGraph = false,
  refreshStatus = true,
  onError?: (error: unknown) => void,
  trigger?: Pick<GitActionOperation, 'condition'> & Partial<Pick<GitActionOperation, 'branches'>>,
): Promise<boolean> {
  const git = useGit.getState()
  if (git.busy) return false
  const graphEpoch = useTabs.getState().diffEpoch[root] ?? 0
  const previousStatus = git.statuses[root]
  const triggerBranches = [
    ...new Set(
      (trigger?.branches ?? (previousStatus?.branch ? [previousStatus.branch] : [])).filter(
        (branch) => branch.trim(),
      ),
    ),
  ]
  const previousBranches = git.branches[root]
  let completed = false
  let headToLocate = ''
  let currentStatusForTrigger: GitStatus | undefined
  let currentBranchesForTrigger: GitBranches | undefined
  git.setBusy(action)
  branchMutationsInProgress.add(root)
  try {
    await waitForIndexQueue(root)
    if (!open(root)) return false
    await run()
    completed = true
    return true
  } catch (error) {
    if (onError) onError(error)
    else reportGitError(error, root, gitOperationLabel(action, t))
    return false
  } finally {
    if (open(root)) {
      git.invalidateBranches(root)
      const refreshes = [git.loadBranches(root, true)]
      if (refreshStatus) refreshes.push(git.refresh(root, true, false))
      await Promise.allSettled(refreshes)
      const currentStatus = useGit.getState().statuses[root]
      const currentBranches = useGit.getState().branches[root]
      currentStatusForTrigger = currentStatus
      currentBranchesForTrigger = currentBranches
      const headChanged = Boolean(
        currentStatus?.isRepo &&
        currentStatus.head &&
        (!previousStatus?.isRepo ||
          previousStatus.head !== currentStatus.head ||
          previousStatus.branch !== currentStatus.branch),
      )
      const branchRefsChanged = !sameGitBranches(previousBranches, currentBranches)
      if (headChanged || (completed && (action === 'pull' || action === 'checkout')))
        headToLocate = currentStatus?.head ?? ''
      else if (
        (bumpGraph || branchRefsChanged) &&
        (useTabs.getState().diffEpoch[root] ?? 0) === graphEpoch
      )
        useTabs.getState().bump(root)
    }
    branchMutationsInProgress.delete(root)
    const completedCherryPick = Boolean(
      currentStatusForTrigger?.isRepo && !currentStatusForTrigger.operation,
    )
    const dispatchedBranches =
      trigger?.condition === 'CHECKOUT'
        ? currentBranchesForTrigger &&
          !currentBranchesForTrigger.detached &&
          currentBranchesForTrigger.current
          ? [currentBranchesForTrigger.current]
          : []
        : triggerBranches
    if (
      completed &&
      trigger &&
      dispatchedBranches.length &&
      (trigger.condition !== 'CHERRY_PICK' || completedCherryPick)
    )
      dispatchGitActionOperation({
        id: crypto.randomUUID(),
        root,
        condition: trigger.condition,
        branches: dispatchedBranches,
      })
    git.setBusy(null)
    if (completed && open(root))
      window.dispatchEvent(new CustomEvent('gitgt:operation-success', { detail: root }))
    if (headToLocate && open(root))
      jumpToGitCommit(root, headToLocate, true, undefined, { fresh: true })
  }
}
/** All file-list actions use the rows the user saw. A queued write must not
 * resolve a new conflict or change a different rename at the same path. */
export function updateIndexFiles(root: string, files: GitFile[], staged: boolean) {
  if (!files.length) return Promise.resolve(false)
  const git = useGit.getState()
  const update = staged ? git.unstage : git.stage
  return update(
    root,
    files.map((file) => file.path),
    files,
  )
}

// Another click can arrive before the queued native write and refresh finish.
// Preserve the index identity of edited additions, copies and renames. A path
// cannot be both untracked and changed on the worktree side.
function pendingIndexStatus(status: GitStatus, paths: string[], unstage: boolean): GitStatus {
  const byPath = (files: GitFile[]) => new Map(files.map((file) => [file.path, file]))
  const staged = byPath(status.staged)
  const changes = byPath(status.changes)
  const untracked = byPath(status.untracked)
  const newPath = (file: GitFile) => ['A', 'C', 'R'].includes(file.status)
  for (const path of paths) {
    const index = staged.get(path)
    const work = changes.get(path) ?? untracked.get(path)
    if (unstage) {
      if (!index) continue
      staged.delete(path)
      if (newPath(index)) {
        changes.delete(path)
        if (work?.status !== 'D') untracked.set(path, { path, status: '?' })
        if (index.status === 'R' && index.originalPath) {
          const original = index.originalPath
          changes.set(original, { path: original, status: untracked.delete(original) ? 'M' : 'D' })
        }
      } else if (untracked.delete(path)) changes.set(path, { path, status: 'M' })
      else if (!work) changes.set(path, index)
    } else if (work) {
      changes.delete(path)
      untracked.delete(path)
      if (index && newPath(index)) {
        if (work.status === 'D') {
          staged.delete(path)
          if (index.status === 'R' && index.originalPath)
            staged.set(index.originalPath, { path: index.originalPath, status: 'D' })
        }
      } else if (work.status === '?') staged.set(path, { path, status: index ? 'M' : 'A' })
      else staged.set(path, work)
    }
  }
  return {
    ...status,
    staged: [...staged.values()],
    changes: [...changes.values()],
    untracked: [...untracked.values()],
  }
}

async function indexMutation(
  root: string,
  action: string,
  run: () => Promise<void>,
  optimistic?: (status: GitStatus) => GitStatus,
) {
  const state = useGit.getState()
  if (state.busy || !open(root)) return false
  if (optimistic && state.statuses[root])
    useGit.setState({ statuses: { ...state.statuses, [root]: optimistic(state.statuses[root]) } })
  useGit.setState((current) => ({
    indexPending: { ...current.indexPending, [root]: (current.indexPending[root] ?? 0) + 1 },
  }))
  publishBusyState()
  const previous = indexQueues.get(root) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(run)
  let completed = false
  const tracked = next
    .then(() => {
      completed = true
      if (open(root))
        window.dispatchEvent(new CustomEvent('gitgt:operation-success', { detail: root }))
    })
    .catch((error) => reportGitError(error, root, gitOperationLabel(action, t)))
  indexQueues.set(root, tracked)
  try {
    await tracked
    return completed
  } finally {
    if (indexQueues.get(root) === tracked) indexQueues.delete(root)
    useGit.setState((current) => {
      const indexPending = { ...current.indexPending }
      if ((indexPending[root] ?? 1) > 1) indexPending[root]--
      else delete indexPending[root]
      return { indexPending }
    })
    if (!useGit.getState().indexPending[root] && open(root)) {
      useTabs.getState().bump(root)
      await useGit.getState().refresh(root, true)
    }
    publishBusyState()
  }
}
type State = {
  statuses: Record<string, GitStatus>
  loading: Record<string, boolean>
  busy: string | null
  actionExecution: { id: string; name: string; root: string; inDialog?: boolean } | null
  indexPending: Record<string, number>
  pendingActionTriggers: number
  pendingActionPrompts: number
  lastRefresh: number
  branches: Record<string, GitBranches>
  branchesLoading: Record<string, boolean>
  branchesAt: Record<string, number>
  /** In-memory author overrides, scoped to a repository tab and never written to Git config. */
  temporaryIdentities: Record<string, GitIdentity>
  identities: Record<string, GitIdentityInfo>
  preferences: GitPreferences
  projectPreferences: Record<string, GitPreferences>
  refresh: (root?: string, force?: boolean, followHead?: boolean) => Promise<void>
  loadBranches: (root: string, force?: boolean) => Promise<void>
  invalidateBranches: (root: string) => void
  setBusy: (busy: string | null) => void
  setUpdatePreparationActivity: (triggers: number, prompts: number) => void
  loadIdentity: (root: string, force?: boolean) => Promise<void>
  setTemporaryIdentity: (root: string, identity: GitIdentity | null) => void
  clearTemporaryIdentity: (root: string) => void
  loadPreferences: (force?: boolean) => Promise<void>
  setPreferences: (patch: Partial<GitPreferences>) => Promise<void>
  loadProjectPreferences: (root: string, force?: boolean) => Promise<void>
  setProjectPreferences: (root: string, patch: Partial<GitPreferences>) => Promise<boolean>
  forget: (root: string, preserveHandoff?: boolean) => void
  isIndexPending: (root: string) => boolean
  scheduleRefresh: (root?: string) => void
  stage: (root: string, paths: string[], expectedChanges?: GitFile[]) => Promise<boolean>
  unstage: (root: string, paths: string[], expectedChanges?: GitFile[]) => Promise<boolean>
  discard: (root: string, paths: string[]) => Promise<void>
  discardFiles: (root: string, paths: string[]) => Promise<void>
  discardAllChanges: (root: string, files: GitFile[], title: string) => Promise<void>
  removeFiles: (root: string, paths: string[]) => Promise<void>
  ignoreFiles: (root: string, paths: string[]) => Promise<void>
  applyLines: (
    root: string,
    rel: string,
    staged: boolean,
    action: 'stage' | 'unstage' | 'discard',
    patch: string,
    lines: GitLineSelection[],
  ) => Promise<boolean>
  commit: (
    root: string,
    message: string,
    options?: GitCommitOptions,
    onRetry?: () => Promise<void>,
  ) => Promise<boolean>
  undoLastCommit: (root: string) => Promise<string | null>
  stashChanges: (root: string, message?: string, keepIndex?: boolean) => Promise<boolean>
  popStash: (root: string, sha?: string) => Promise<boolean>
  clearStash: (root: string) => Promise<boolean>
  resetAll: (root: string) => Promise<void>
  continueOperation: (
    root: string,
    message: string,
    options?: { bypassHooks?: boolean; sign?: boolean; signOff?: boolean },
  ) => Promise<boolean>
  abortOperation: (root: string, options?: { skipConfirmation?: boolean }) => Promise<boolean>
  skipOperation: (root: string) => Promise<boolean>
  markResolved: (root: string, paths: string[]) => Promise<boolean>
  resetConflict: (root: string, rel: string) => Promise<void>
  pull: (root: string) => Promise<void>
  pullSelection: (root: string, request: GitPullSelection) => Promise<boolean>
  push: (root: string) => Promise<void>
  /** Background calls report whether this tick's local reads were handled. */
  fetch: (root: string, source?: GitFetchSource) => Promise<boolean>
  forcePush: (root: string, onRetry?: () => void) => Promise<boolean>
  fetchBranch: (root: string, target: GitBranchTarget) => Promise<boolean>
  pullBranch: (root: string, target: GitBranchTarget) => Promise<boolean>
  renameBranch: (root: string, target: GitBranchTarget, name: string) => Promise<boolean>
  deleteBranch: (
    root: string,
    target: GitBranchTarget,
    remote: boolean,
    force: boolean,
  ) => Promise<boolean>
  integrateBranch: (
    root: string,
    target: GitBranchTarget,
    rebase: boolean,
    options?: GitMergeDialogOptions,
  ) => Promise<boolean>
}
export const useGit: UseBoundStore<StoreApi<State>> = create<State>((set, get) => ({
  statuses: {},
  loading: {},
  busy: null,
  actionExecution: null,
  indexPending: {},
  pendingActionTriggers: 0,
  pendingActionPrompts: 0,
  lastRefresh: 0,
  branches: {},
  branchesLoading: {},
  branchesAt: {},
  temporaryIdentities: {},
  identities: {},
  preferences: defaults,
  projectPreferences: {},
  setBusy: (busy) => {
    set({ busy })
    publishBusyState()
  },
  setUpdatePreparationActivity: (pendingActionTriggers, pendingActionPrompts) => {
    set({
      pendingActionTriggers: Math.max(0, pendingActionTriggers),
      pendingActionPrompts: Math.max(0, pendingActionPrompts),
    })
    publishBusyState()
  },
  refresh: async (root, force = false, followHead = true) => {
    const roots = root ? [root] : useWorkspace.getState().roots.map((item) => item.id)
    await Promise.all(
      roots.map(async (target) => {
        if (
          !open(target) ||
          (!force && !(get().projectPreferences[target] ?? get().preferences).autoRefresh)
        )
          return
        const epoch = readEpoch(target)
        const pending = refreshes.get(target)
        if (pending) {
          if (force) refreshAgain.add(target)
          await pending
          // A forced request can arrive just after the active read checks its
          // repeat flag but before its cleanup runs. Preserve that request and
          // drain it here instead of returning a stale status snapshot.
          if (
            force &&
            epoch === readEpochs.get(target) &&
            refreshAgain.delete(target) &&
            open(target)
          )
            await get().refresh(target, true, followHead)
          return
        }
        const read = (async () => {
          set((state) => ({ loading: { ...state.loading, [target]: true } }))
          do {
            refreshAgain.delete(target)
            try {
              const status = await residentRead(target, 'status', (id) => api.gitStatus(target, id))
              if (open(target) && epoch === readEpochs.get(target) && !refreshAgain.has(target)) {
                const previous = get().statuses[target]
                const positionChanged =
                  previous?.isRepo &&
                  status.isRepo &&
                  status.head &&
                  (previous.branch !== status.branch ||
                    previous.head !== status.head ||
                    previous.ahead !== status.ahead ||
                    previous.behind !== status.behind)
                useWorkspace.getState().setGitRepo(target, status.isRepo)
                set((state) => ({
                  ...(sameGitStatus(state.statuses[target], status)
                    ? {}
                    : { statuses: { ...state.statuses, [target]: status } }),
                  lastRefresh: Date.now(),
                }))
                if (followHead && positionChanged && !branchMutationsInProgress.has(target))
                  jumpToGitCommit(target, status.head, true, undefined, { fresh: true })
              }
            } catch (error) {
              if (
                open(target) &&
                epoch === readEpochs.get(target) &&
                errorCode(error) !== 'git.readCancelled'
              )
                reportGitError(error, target)
            }
          } while (refreshAgain.has(target) && open(target) && epoch === readEpochs.get(target))
        })()
        refreshes.set(target, read)
        try {
          await read
        } finally {
          if (refreshes.get(target) === read) {
            refreshes.delete(target)
          }
          if (epoch === readEpochs.get(target)) {
            set((state) => {
              const loading = { ...state.loading }
              delete loading[target]
              return { loading }
            })
          }
        }
      }),
    )
  },
  scheduleRefresh: (root) => {
    void get().refresh(root)
  },
  isIndexPending: (root) => Boolean(get().indexPending[root]),
  loadBranches: async (root, force = false) => {
    if (!open(root)) return
    const epoch = readEpoch(root)
    const pending = branchReads.get(root)
    if (pending) {
      if (force) branchesAgain.add(root)
      await pending
      // Keep a forced ref refresh that raced the active read's final loop
      // check, so Pull cannot proceed with stale branch refs.
      if (force && epoch === readEpochs.get(root) && branchesAgain.delete(root) && open(root))
        await get().loadBranches(root, true)
      return
    }
    if (!force && get().branches[root] && Date.now() - (get().branchesAt[root] ?? 0) < 30000) return
    set((state) => ({ branchesLoading: { ...state.branchesLoading, [root]: true } }))
    const read = (async () => {
      do {
        branchesAgain.delete(root)
        try {
          const branches = await residentRead(root, 'branches', (id) => api.gitBranches(root, id))
          if (open(root) && epoch === readEpochs.get(root) && !branchesAgain.has(root)) {
            const previous = get().branches[root]
            const changed = !sameGitBranches(previous, branches)
            set((state) => ({
              ...(changed ? { branches: { ...state.branches, [root]: branches } } : {}),
              branchesAt: { ...state.branchesAt, [root]: Date.now() },
            }))
            // The first history read has its own fresh ref snapshot; do not cancel/restart it.
            if (changed && previous && !branchMutationsInProgress.has(root))
              useTabs.getState().bump(root)
          }
        } catch (error) {
          if (
            open(root) &&
            epoch === readEpochs.get(root) &&
            errorCode(error) !== 'git.readCancelled'
          )
            reportGitError(error, root)
        }
      } while (branchesAgain.has(root) && open(root) && epoch === readEpochs.get(root))
    })()
    branchReads.set(root, read)
    try {
      await read
    } finally {
      if (branchReads.get(root) === read) {
        branchReads.delete(root)
      }
      if (epoch !== readEpochs.get(root)) return
      set((state) => {
        const branchesLoading = { ...state.branchesLoading }
        delete branchesLoading[root]
        return { branchesLoading }
      })
    }
  },
  invalidateBranches: (root) =>
    set((state) => ({ branchesAt: { ...state.branchesAt, [root]: 0 } })),
  loadIdentity: async (root, force = false) => {
    if (!force && get().identities[root]) return
    if (!open(root)) return
    return readConfiguration(
      root,
      'identity',
      force,
      () => api.gitIdentity(root),
      (info) => set((state) => ({ identities: { ...state.identities, [root]: info } })),
    )
  },
  setTemporaryIdentity: (root, identity) =>
    set((state) => {
      const temporaryIdentities = { ...state.temporaryIdentities }
      if (identity) temporaryIdentities[root] = identity
      else delete temporaryIdentities[root]
      return { temporaryIdentities }
    }),
  clearTemporaryIdentity: (root) =>
    set((state) => {
      if (!state.temporaryIdentities[root]) return state
      const temporaryIdentities = { ...state.temporaryIdentities }
      delete temporaryIdentities[root]
      return { temporaryIdentities }
    }),
  loadPreferences: (force = false) =>
    readConfiguration('', 'preferences', force, api.gitPreferences, (preferences) =>
      set({ preferences }),
    ),
  setPreferences: async (patch) => {
    try {
      const preferences = await api.gitSetPreferences(patch)
      delete globalReads.preferences
      set({ preferences })
    } catch (error) {
      reportGitError(error)
    }
  },
  loadProjectPreferences: async (root, force = false) => {
    if (!force && get().projectPreferences[root]) return
    if (!open(root)) return
    return readConfiguration(
      root,
      'preferences',
      force,
      () => api.gitProjectPreferences(root),
      (value) =>
        set((state) => ({ projectPreferences: { ...state.projectPreferences, [root]: value } })),
    )
  },
  setProjectPreferences: async (root, patch) => {
    const epoch = open(root) ? readEpoch(root) : undefined
    try {
      const value = await api.gitSetProjectPreferences(root, patch)
      if (epoch && open(root) && epoch === readEpochs.get(root)) {
        delete epoch.preferences
        set((state) => ({ projectPreferences: { ...state.projectPreferences, [root]: value } }))
      }
      return true
    } catch (error) {
      reportGitError(error, root)
      return false
    }
  },
  forget: (root, preserveHandoff = false) => {
    readEpochs.delete(root)
    for (const id of residentReads.get(root) ?? []) void api.gitCancelRead(id).catch(() => {})
    residentReads.delete(root)
    refreshes.delete(root)
    refreshAgain.delete(root)
    branchReads.delete(root)
    branchesAgain.delete(root)
    forgetGitGraph(root, preserveHandoff)
    set((state) => {
      const statuses = { ...state.statuses },
        loading = { ...state.loading },
        branches = { ...state.branches },
        branchesAt = { ...state.branchesAt },
        branchesLoading = { ...state.branchesLoading },
        identities = { ...state.identities },
        projectPreferences = { ...state.projectPreferences }
      for (const map of [
        statuses,
        loading,
        branches,
        branchesAt,
        branchesLoading,
        identities,
        projectPreferences,
      ])
        delete map[root]
      return {
        statuses,
        loading,
        branches,
        branchesAt,
        branchesLoading,
        identities,
        projectPreferences,
      }
    })
  },
  stage: async (root, paths, expectedChanges) => {
    return indexMutation(
      root,
      'stage',
      () => api.gitStage(root, paths, expectedChanges),
      (status) => pendingIndexStatus(status, paths, false),
    )
  },
  unstage: async (root, paths, expectedChanges) => {
    return indexMutation(
      root,
      'unstage',
      () => api.gitUnstage(root, paths, expectedChanges),
      (status) => pendingIndexStatus(status, paths, true),
    )
  },
  discard: async (root, paths) => get().discardFiles(root, paths),
  discardFiles: async (root, paths) => {
    const status = get().statuses[root]
    if (!status || !paths.length) return
    const selected = new Set(paths)
    const files = [...status.changes, ...status.untracked].filter((file) => selected.has(file.path))
    if (files.length !== selected.size) return
    await get().discardAllChanges(root, files, t('git.discardChanges'))
  },
  discardAllChanges: async (root, files, title) => {
    if (get().busy || get().isIndexPending(root) || !files.length || !files.every(canBatchFile))
      return
    const tracked = files.filter((file) => file.status !== '?')
    const untracked = files.filter((file) => file.status === '?')
    const snapshot = await discardSnapshot(
      root,
      [...tracked, ...untracked].map((file) => file.path),
    )
    if (
      !snapshot ||
      !open(root) ||
      !(await useUi.getState().confirm(discardConfirmation(files, title, t)))
    )
      return
    await branchMutation(
      root,
      'discard',
      async () => {
        const result = await api.gitDiscardChanges(
          root,
          tracked.map((file) => file.path),
          untracked.map((file) => file.path),
          tracked,
          snapshot,
        )
        if (result.error) throw result.error
      },
      true,
    )
  },
  removeFiles: async (root, paths) => {
    if (
      !(await useUi
        .getState()
        .confirm({ title: t('git.removeFiles'), message: paths.join('\n'), danger: true }))
    )
      return
    await branchMutation(
      root,
      'remove',
      async () => {
        const result = await api.gitRemoveFiles(root, paths)
        if (result.error) throw result.error
      },
      true,
    )
  },
  ignoreFiles: async (root, paths) => {
    await branchMutation(root, 'ignore', () => api.gitIgnoreFiles(root, paths), true)
  },
  applyLines: async (root, rel, staged, action, patch, lines) => {
    let success = false
    const snapshot = action === 'discard' ? await discardSnapshot(root, [rel]) : undefined
    if (action === 'discard' && (!snapshot || !open(root))) return false
    if (
      action === 'discard' &&
      !(await useUi
        .getState()
        .confirm({ title: t('git.discardChanges'), message: rel, danger: true }))
    )
      return false
    await indexMutation(root, action, async () => {
      await api.gitApplyLines(
        root,
        rel,
        staged,
        action,
        patch,
        lines,
        ...(snapshot ? [snapshot] : []),
      )
      success = true
    })
    return success
  },
  commit: async (root, message, options, onRetry) => {
    const condition: GitActionOperation['condition'] =
      get().statuses[root]?.operation?.kind === 'cherry-pick' ? 'CHERRY_PICK' : 'COMMIT'
    const commitOptions = {
      ...options,
      identity: commitIdentity(root),
      resetAuthor: options?.resetAuthor ?? Boolean(get().temporaryIdentities[root]),
    }
    const attemptCommit = (
      attemptOptions: GitCommitOptions,
      mayOfferBypass: boolean,
    ): Promise<boolean> =>
      branchMutation(
        root,
        'commit',
        async () => {
          const result = await api.gitCommit(root, message, attemptOptions)
          if (result.historyError)
            useUi
              .getState()
              .toast(
                t('git.historySaveFailed', { error: errorText(result.historyError) }),
                'warning',
              )
        },
        true,
        true,
        (error) => {
          reportGitError(error, root, gitOperationLabel('commit', t), {
            standaloneOperation: 'commit',
            retryHookFailure:
              mayOfferBypass && paramsOf(error).retrySnapshot
                ? async () => {
                    const ok = await attemptCommit(
                      {
                        ...attemptOptions,
                        skipHooks: true,
                        retrySnapshot: paramsOf(error).retrySnapshot,
                      },
                      false,
                    )
                    if (ok) await onRetry?.()
                    return ok
                  }
                : undefined,
          })
        },
        { condition },
      )
    return attemptCommit(commitOptions, !commitOptions.skipHooks && !commitOptions.amend)
  },
  undoLastCommit: async (root) => {
    if (
      !(await useUi.getState().confirm({
        title: t('git.undoLastCommit'),
        message: t('git.undoLastCommit'),
        danger: true,
      }))
    )
      return null
    let message: string | null = null
    const ok = await branchMutation(
      root,
      'undo-commit',
      async () => {
        const result = await api.gitUndoCommit(root)
        message = result.message
      },
      true,
    )
    return ok ? message : null
  },
  stashChanges: (root, message, keepIndex = false) =>
    branchMutation(
      root,
      'stash',
      () => api.gitStash(root, message, commitIdentity(root), keepIndex),
      true,
      true,
      undefined,
      { condition: 'STASH' },
    ),
  popStash: (root, sha) =>
    branchMutation(root, 'pop-stash', () => api.gitStashPop(root, sha), true),
  clearStash: (root) => branchMutation(root, 'clear-stash', () => api.gitClearStash(root)),
  resetAll: async (root) => {
    const viewGeneration = useWorkspace.getState().viewGeneration
    const isActiveRepository = () => {
      const workspace = useWorkspace.getState()
      return (
        workspace.activeRootId === root &&
        workspace.viewGeneration === viewGeneration &&
        workspace.roots.some((item) => item.id === root && item.isGitRepo)
      )
    }
    if (!isActiveRepository()) return
    try {
      const preview = await api.gitReturnPreview(root, null)
      // Switching away and back creates a new view generation; stale previews
      // must not reopen destructive confirmation in that later view.
      if (!isActiveRepository()) return
      const confirmed = await useUi.getState().confirm({
        title: t('git.resetAll'),
        message: t('git.graph.resetPrimaryConfirm', { branch: preview.branch }),
        danger: true,
      })
      if (!confirmed || !isActiveRepository()) return
      await branchMutation(root, 'reset-all', () => api.gitResetReturn(root, preview, true), true)
    } catch (error) {
      if (isActiveRepository()) reportGitError(error, root, t('git.resetAll'))
    }
  },
  continueOperation: (root, message, options) => {
    const cherryPick = get().statuses[root]?.operation?.kind === 'cherry-pick'
    return branchMutation(
      root,
      'continue',
      () =>
        api.gitContinue(
          root,
          message.trim() ? message : null,
          commitIdentity(root),
          options?.bypassHooks ?? true,
          options && { sign: options.sign, signOff: options.signOff },
        ),
      true,
      true,
      undefined,
      cherryPick ? { condition: 'CHERRY_PICK' } : undefined,
    )
  },
  abortOperation: async (root, options) => {
    if (
      !options?.skipConfirmation &&
      !(await useUi
        .getState()
        .confirm({ title: t('git.menu.abort'), message: t('git.menu.abort'), danger: true }))
    )
      return false
    return branchMutation(root, 'abort', () => api.gitAbort(root), true)
  },
  skipOperation: async (root) =>
    (await useUi
      .getState()
      .confirm({ title: t('git.menu.skip'), message: t('git.menu.skip'), danger: true })) &&
    (await branchMutation(root, 'skip', () => api.gitSkip(root), true)),
  markResolved: (root, paths) =>
    branchMutation(root, 'resolve-conflict', () => api.gitMarkResolved(root, paths), true),
  resetConflict: async (root, rel) => {
    if (
      !(await useUi.getState().confirm({
        title: t('git.regenerateMarkers'),
        message: t('git.regenerateMarkersConfirm', { path: rel }),
        danger: true,
      }))
    )
      return
    await branchMutation(root, 'conflict-reset', () => api.gitConflictReset(root, rel), true)
  },
  pull: async (root) => {
    await branchMutation(
      root,
      'pull',
      () => api.gitPull(root, commitIdentity(root)),
      true,
      true,
      undefined,
      {
        condition: 'PULL',
      },
    )
  },
  pullSelection: (root, request) =>
    branchMutation(
      root,
      'pull',
      () => api.gitPullSelection(root, { ...request, identity: commitIdentity(root) }),
      true,
      true,
      undefined,
      { condition: 'PULL', branches: [request.localBranch] },
    ),
  push: async (root) => {
    await pushMutation(root, api.gitPush)
  },
  fetch: async (root, source) => {
    if (source !== 'background') return fetchRepository(root, source)
    if (!canRefreshInBackground(root)) return false
    const epoch = readEpoch(root)
    try {
      await api.gitFetch(root, source)
    } catch (error) {
      const code = errorCode(error)
      if (code === 'git.readCancelled' || code === 'git.noRemote') return false
      // A later remote can fail after earlier refs or tags have already moved.
      logGitError(error, root, t('git.fetchBranch'))
    }
    if (!open(root) || epoch !== readEpochs.get(root)) return false
    const before = useTabs.getState().diffEpoch[root] ?? 0
    get().invalidateBranches(root)
    await Promise.allSettled([get().refresh(root, true), get().loadBranches(root, true)])
    if (
      open(root) &&
      epoch === readEpochs.get(root) &&
      (useTabs.getState().diffEpoch[root] ?? 0) === before
    )
      useTabs.getState().bump(root)
    return true
  },
  forcePush: (root, onRetry) => pushMutation(root, api.gitForcePush, undefined, onRetry),
  fetchBranch: (root, target) =>
    branchMutation(
      root,
      'fetch-branch',
      () => api.gitFetchBranch(root, target),
      false,
      true,
      undefined,
      {
        condition: 'FETCH',
        branches: [fetchedBranchName(target)],
      },
    ),
  pullBranch: (root, target) =>
    branchMutation(root, 'pull', () => api.gitPullBranch(root, target), true, true, undefined, {
      condition: 'PULL',
      branches: [target.name],
    }),
  renameBranch: (root, target, name) =>
    branchMutation(root, 'rename', () => api.gitRenameBranch(root, target, name)),
  deleteBranch: (root, target, remote, force) =>
    branchMutation(root, 'delete-branch', async () => {
      const result = await api.gitDeleteBranch(root, target, remote, force)
      if (result.error) throw result.error
    }),
  integrateBranch: (root, target, rebase, options) =>
    branchMutation(
      root,
      rebase ? 'rebase' : 'merge',
      () => api.gitIntegrateBranch(root, target, rebase, commitIdentity(root), options),
      true,
    ),
}))

export function fetchRepository(root: string, source?: 'refresh') {
  return branchMutation(
    root,
    'fetch',
    () => api.gitFetch(root, source),
    true,
    false,
    (error) => {
      if (source === 'refresh' && errorCode(error) === 'git.noRemote') return
      reportGitError(error, root, gitOperationLabel('fetch', t))
    },
    { condition: 'FETCH' },
  )
}

export function checkoutBranch(root: string, target: GitBranchTarget) {
  return branchMutation(
    root,
    'checkout',
    () => api.gitCheckout(root, target.name, target.kind),
    true,
    true,
    undefined,
    { condition: 'CHECKOUT' },
  )
}

export function publishBusyState() {
  const state = useGit.getState()
  const busy =
    state.busy ??
    (Object.values(state.indexPending).some(Boolean)
      ? 'index'
      : state.actionExecution
        ? 'action'
        : state.pendingActionPrompts > 0
          ? 'action-prompt'
          : state.pendingActionTriggers > 0
            ? 'action-trigger'
            : null)
  window.dispatchEvent(
    new CustomEvent('git:busy', {
      detail: { busy, pendingActionPrompts: state.pendingActionPrompts },
    }),
  )
}

function pushMutation(
  root: string,
  run: (root: string, snapshot?: string) => Promise<unknown>,
  branches?: string[],
  onRetry?: () => void,
  onChanged?: () => void,
) {
  const action = run === api.gitForcePush ? 'force-push' : 'push'
  const attempt = async (snapshot?: string): Promise<boolean> => {
    let changed = false
    const ok = await branchMutation(
      root,
      action,
      () => run(root, snapshot),
      false,
      true,
      (error) => {
        if (
          onChanged &&
          !paramsOf(error).failedHook &&
          (errorCode(error) === 'git.graphChanged' || errorCode(error) === 'git.remoteChanged')
        ) {
          changed = true
          logGitError(error, root, gitOperationLabel(action, t))
          return
        }
        const key = paramsOf(error).retrySnapshot
        reportGitError(error, root, gitOperationLabel(action, t), {
          standaloneOperation: 'push',
          retryHookFailure:
            !snapshot && key
              ? async () => {
                  const ok = await attempt(key)
                  if (ok) onRetry?.()
                  return ok
                }
              : undefined,
        })
      },
      { condition: 'PUSH', branches },
    )
    // A review dialog can open only after branchMutation refreshes refs and releases busy.
    if (changed) onChanged?.()
    return ok
  }
  return attempt()
}

export function pushSelection(
  root: string,
  request: GitPushSelection,
  onRetry?: () => void,
  onChanged?: () => void,
) {
  return pushMutation(
    root,
    async (_, retrySnapshot) => {
      const result = await api.gitPushSelection(
        root,
        retrySnapshot ? { ...request, retrySnapshot } : request,
      )
      if (result.trackingError)
        reportGitError(result.trackingError, root, t('git.repo.trackingFailed'))
      else if (result.output.trim()) useUi.getState().toast(result.output, 'success')
    },
    request.branches.map((item) => item.local),
    onRetry,
    request.requireNoUpstream ? onChanged : undefined,
  )
}
