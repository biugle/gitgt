import { nativeCall as invoke } from '../../../lib/api'
import { hasMessage, t } from '../i18n'
import { normalizeGitActions } from './gitActionTriggers'
export type PreviewFormat = { encoding?: string; eol?: 'LF' | 'CRLF' | 'CR' | 'mixed' }
export type GitFile = { originalPath?: string | null; path: string; status: string }

export type LineHistorySource =
  | { kind: 'commit'; sha: string }
  | { kind: 'working'; expected?: string; original?: string }
  | { kind: 'index'; expected?: string }
  | { kind: 'draft'; text: string }
export type LineHistoryQuery = {
  root: string
  rel: string
  line: number
  source: LineHistorySource
}
export type LineHistoryResult = {
  commits: { sha: string; author: string; time: number; subject: string; patch: string }[]
  truncated: boolean
}

export type GitFileHistoryEntry = GitGraphCommit & {
  path: string
  previousPath: string | null
  status: string
}
export type GitFileHistoryPage = {
  entries: GitFileHistoryEntry[]
  anchor: string
  hasMore: boolean
}
export type GitFlowKind = 'feature' | 'release' | 'hotfix'
export type GitFlowConfig = {
  production: string
  development: string
  feature: string
  release: string
  hotfix: string
}
type GitFlowPlan = {
  branch: string
  sha: string
  kind: GitFlowKind
  config: GitFlowConfig
  tag: string | null
  deleteBranch: boolean
}
export type GitFlowInfo = {
  configured: boolean
  config: GitFlowConfig
  branches: string[]
  current: string
  pending: GitFlowPlan | null
}
export type GitLfsInfo = {
  available: boolean
  version: string
  patterns: string[]
  truncated: boolean
}
export type GitLfsAction =
  'initialize' | 'track' | 'untrack' | 'pull' | 'fetch' | 'push' | 'checkout' | 'prune'
export type GitBranch = {
  /** Local branches use short names (main), remote ones carry the remote (origin/main) */
  name: string
  kind: 'local' | 'remote'
  current: boolean
  upstream: string
  ahead?: number
  behind?: number
  sha: string
  /** Last commit time (unix seconds) */
  time: number
  /** Last commit subject */
  subject: string
}
export type GitWorktreeRef = { branch: string }

export type GitBranches = {
  current: string
  detached: boolean
  branches: GitBranch[]
}
export type GitBranchPage = GitBranches & {
  head: string
  remotes: GitRemote[]
  hasMore: boolean
  nextCursor: string
}

/** merge | cherry-pick | revert | rebase */
export type GitOperationKind = 'merge' | 'cherry-pick' | 'revert' | 'rebase' | 'am'

type GitOperation = {
  kind: GitOperationKind
  label: string
  canSkip: boolean
}

export type GitDiscardResult = {
  restored: string[]
  deleted: string[]
  error: CodedError | null
}

export type GitRemoveResult = { deleted: string[]; error: CodedError | null }
export type GitIdentity = { name: string; email: string }
export type GitIdentityInfo = { global: GitIdentity; effective: GitIdentity; useGlobal: boolean }
export type GitPreferences = {
  mergeAutoCommit: boolean
  mergeLog: boolean
  mergeNoFf: boolean
  pullRebase: boolean
  fetchAllRemotes: boolean
  fetchPrune: boolean
  fetchTags: boolean
  autoRefresh: boolean
  refreshFetchAll: boolean
  backgroundFetch: boolean
  disableSubmoduleRecursion: boolean
}
export type GitRemote = {
  name: string
  url: string
  fetchSnapshot?: string
  push?: { urls: string[]; snapshot: string }
}
export type GitRemoteDetails = {
  url: string
  pushUrls: string[]
  useFetchUrl: boolean
  tracking: string[]
  editable: boolean
  snapshot: string
}
export type GitFetchSource = 'background' | 'refresh'
export type GitStashEntry = { selector: string; sha: string; time: number; message: string }
export type GitStashPage = { entries: GitStashEntry[]; hasMore: boolean }
export type GitCommitResult = { output: string; historyError: CodedError | null }
export type GitCommitHistory = { messages: string[]; usedTemplates?: string[]; limit: number }
export type GitCommandHistoryEntry = {
  id: string
  startedAt: number
  command: string
  operationType: string
  stdout: string
  stderr: string
  status: 'running' | 'success' | 'failure' | 'cancelled' | 'interrupted'
  exitCode: number | null
  durationMs: number
  result: string
}
export type GitSigningConfig = { format: string; key: string; program: string; ready: boolean }
export type GitSigningKey = {
  id: string
  fingerprint: string
  user: string
  algorithm: string
  created: number
  expires: number
  usable: boolean
}
export type GitCommitOptions = {
  retrySnapshot?: string
  amend?: boolean
  allowEmptyMessage?: boolean
  skipHooks?: boolean
  signOff?: boolean
  sign?: boolean
  identity?: GitIdentity | null
  resetAuthor?: boolean
}
export type GitBranchTarget = { name: string; kind: 'local' | 'remote' }
export type GitMergeDialogOptions = { commit: boolean; log: boolean }
export type GitMergePreviewResult =
  | { kind: 'included' | 'fastForward' | 'fastForwardOnly' | 'clean' | 'unavailable' }
  | { kind: 'conflicts'; count: number; paths: string[] }
export type GitGraphRef = {
  name: string
  kind: 'local' | 'remote' | 'tag' | 'remote-tag'
  sha: string
  ahead?: number
  behind?: number
}
export type GitGraphCommit = {
  sha: string
  parents: string[]
  parentsTruncated?: boolean
  subject: string
  author: string
  email: string
  time: number
}
export type GitTrackingDirection = 'ahead' | 'behind'
export type GitTrackingPage = {
  upstream: string
  snapshot: string
  commits: Pick<GitGraphCommit, 'sha' | 'author' | 'time' | 'subject'>[]
  hasMore: boolean
}
export type GitConflictStages = {
  base: string | null
  ours: string | null
  theirs: string | null
  truncated: boolean
}
export type GitConflictSelection = { id: string; fingerprint: string }
export type GitConflictPreview = {
  fingerprint: string
  blocks: {
    id: string
    before: string
    ours: string
    theirs: string
    startLine: number
    endLine: number
  }[]
  trailing: string
  truncated: boolean
}
export type GitGraphQuery = {
  relatedRemotes?: boolean
  remoteTags?: boolean
  remoteSource?: string | null
  scope: 'all' | 'local' | 'current' | 'branch'
  branch?: string | null
  total?: number | null
  remote: boolean
  ascending: boolean
  search: string
  offset: number
  limit: number
  snapshot: string | null
  light: boolean
  includeLayoutSeed?: boolean
}
export type GitGraphPage = {
  sources?: string[]
  commits: GitGraphCommit[]
  layoutSeed?: Pick<GitGraphCommit, 'sha' | 'parents' | 'parentsTruncated'>[]
  refs: GitGraphRef[]
  head: string
  branch: string
  baseline?: string | null
  snapshot: string
  offset: number
  hasMore: boolean
  branches: string[]
  total: number | null
}
export type GitGraphLabel = {
  name: string
  kind: 'head' | 'local' | 'remote' | 'tag' | 'remote-tag'
}
export type GitGraphDetail = GitGraphCommit & {
  body: string
  authorTime: number
  committer?: string
  committerEmail?: string
  labels: GitGraphLabel[]
  labelsTruncated: boolean
}
export type GitGraphFiles = { files: GitFile[]; hasMore: boolean }
export type GitFileBlame = { lines: string[]; ranges: BlameRange[]; truncated: boolean }
export type GitHistoryAction = {
  action:
    | 'checkout'
    | 'checkout-as'
    | 'return'
    | 'tag'
    | 'reset'
    | 'recover'
    | 'rebase'
    | 'revert'
    | 'cherry-pick'
    | 'merge'
    | 'branch'
  sha: string
  expectedHead: string
  name?: string
  checkout?: boolean
  source?: { name: string; kind: 'local' | 'remote' }
  noCommit?: boolean
  includeSource?: boolean
  mode?: 'soft' | 'mixed' | 'hard'
  mainline?: number
  identity?: GitIdentity | null
}
export type GitResetReturnPreview = {
  branch: string
  head: string
  target: string
  fingerprint: string
}
export type GitRepositoryRef = {
  name: string
  kind: 'local' | 'remote'
  sha: string
  upstream: string
  ahead?: number
  behind?: number
}
export type GitTag = {
  name: string
  sha: string
  commit: string
  kind: 'local' | 'remote'
  remote?: string | null
}
export type GitTagSyncChange = { name: string; action: 'added' | 'updated' | 'removed' }
export type GitTagSyncPreview = {
  remote: string
  fingerprint: string
  localCount: number
  remoteCount: number
  added: number
  updated: number
  removed: number
  changes: GitTagSyncChange[]
  omitted: GitTagSyncChange[]
}
export type GitActionTitleColor = 'default' | 'accent' | 'success' | 'warning' | 'danger'
export type GitActionTriggerCondition =
  'PUSH' | 'PULL' | 'FETCH' | 'COMMIT' | 'CHECKOUT' | 'STASH' | 'CHERRY_PICK' | 'ADD_TAG'
export type GitActionTriggerConfig = {
  enabled: boolean
  conditions: GitActionTriggerCondition[]
  projects: string[]
  branches: string[]
  promptTimeoutSeconds: number
  autoRun: boolean
}
export type GitActionProjectOption = { root: string; name: string }
export type GitAction = {
  id: string
  name: string
  command: string
  titleColor?: GitActionTitleColor
  /** An unset value inherits the global Actions output preference. */
  showOutput?: boolean
  trigger?: GitActionTriggerConfig
}
export type GitActions = { revision: string; actions: GitAction[]; showOutput: boolean }
export type GitActionEnvironmentVariable = { name: string; value: string }
type GitActionEnvironmentScope = {
  revision: string
  variables: GitActionEnvironmentVariable[]
}
export type GitActionEnvironments = {
  project: GitActionEnvironmentScope
  global: GitActionEnvironmentScope
}
export type GitActionEnvironmentScopeName = 'project' | 'global'
export type GitCleanupKind = 'stashes' | 'tags' | 'branches'
export type BranchReviewRow = {
  remote?: string | null
  name: string
  tip: string
  upstream: string
  ahead: number
  behind: number
  gone: boolean
  date: string
  merged: boolean
  protected: boolean
}
export type GitCleanupPreview = {
  deleteRemote?: boolean
  remoteFingerprint?: string
  mergeBase?: string
  baseRef?: string
  remoteBases?: string[]
  branches?: BranchReviewRow[]
  selected?: string[]
  kind: GitCleanupKind
  count: number
  names: string[]
  omittedNames: string[]
  protected: string[]
  unmerged: number
  force: boolean
  fingerprint: string
}
export type GitUpstream = { remote: string; branch: string }
export type GitUpstreamPreview = {
  current: GitUpstream | null
  choices: Record<string, string[]>
  snapshot: string
}
export type GitRepositoryRefs = {
  head: string
  current: string
  refs: GitRepositoryRef[]
  remotes: GitRemote[]
  defaultPushRemote?: string
  defaultFetchRemote?: string
  tagSnapshot: string
  hasTags?: boolean
}
export type GitPushSelection = {
  remote: string
  expectedUrl: string
  expectedPush?: string
  requireNoUpstream?: boolean
  retrySnapshot?: string
  branches: {
    local: string
    remote: string
    sha: string
    remoteSha: string | null
    track: boolean
  }[]
  tags: boolean
  tagSnapshot: string
  force: boolean
}
export type GitRebaseEntry = {
  sha: string
  subject: string
  parents: string[]
  time: number
  action: 'pick' | 'edit' | 'reword' | 'squash' | 'drop'
  message: string | null
  segment: number
}
export type GitRebasePlan = {
  root: string
  gitdir: string
  head: string
  branch: string
  base: string
  entries: GitRebaseEntry[]
  order: string[]
}
type GitRemoteRepair = {
  name: string
  branchDifferences: number
  missingTags: string[]
  localOnlyTags: string[]
  conflictingTags: string[]
}
export type GitRepairPreview = {
  locks: GitLock[]
  head: string
  target: string
  targetHead: string
  operation: string | null
  remotes: GitRemoteRepair[]
  issues: unknown[]
  resetPreview: GitResetReturnPreview | null
}
export type GitRepairResult = { removedLocks: string[]; reports: GitRemoteRepair[]; target: string }
export type GitLock = { path: string; fingerprint: string; ageSeconds: number; eligible: boolean }
type GitConfigEntry = { key: string; value: string }
export type GitGlobalConfiguration = {
  options: Record<string, string>
  aliases: GitConfigEntry[]
  rewrites: GitConfigEntry[]
  helpers: string[]
  systemLongpaths: string
}
export type GitAuthentication = {
  discoveryLimited?: boolean
  helpers: string[]
  globalHelpers: string[]
  accounts: {
    url: string
    host: string
    username: string
    stored: boolean
    status: 'saved' | 'missing' | 'unavailable'
  }[]
}
export type GitSshPaths = { keyPath: string; configPath: string }
type GitSshCommand = { command: string; paths: GitSshPaths | null }
export type GitSshInfo = {
  global: GitSshCommand
  effectiveCommand: string
  environmentOverride: boolean
  executablePath?: string | null
  configPath: string
  configExists?: boolean
  agentSocket?: string | null
  agentStatus?: 'loaded' | 'empty' | 'unavailable' | 'unknown'
  keys: string[]
  hostsStatic?: boolean
  hosts: Record<string, string>[]
}
export type GitBranchDeleteResult = {
  localDeleted: boolean
  remoteDeleted: boolean
  error: CodedError | null
}

export type GitUndoResult = {
  message: string
  /** Post-reset status when it could be read; null tells the UI to run its normal refresh. */
  status: GitStatus | null
}

export type GitStatus = {
  isRepo: boolean
  branch: string
  head: string
  ahead: number
  behind: number
  staged: GitFile[]
  changes: GitFile[]
  untracked: GitFile[]
  /** Conflicted files; status is the two-letter XY: UU / AA / DU / UD / AU / UA / DD */
  conflicts: GitFile[]
  operation: GitOperation | null
  pendingMessage: string
  error: string | null
}

type BlameRange = {
  startLine: number
  lineCount: number
  /** Line number of the range's first line in the commit that introduced it */
  origLine: number
  /** Path the line had inside the introducing commit; rename-aware diff target */
  origPath: string
  sha: string
  author: string
  authorEmail: string
  authorTime: number
  summary: string
  uncommitted: boolean
  previousSha: string | null
  previousPath: string | null
}

export type BlameResult = {
  disabled: boolean
  reason: string | null
  lineCount: number
  ranges: BlameRange[]
  root: string
  rel: string
  /** Git identity of the current user, used to render `You` */
  currentUserName: string
  currentUserEmail: string
  /** Editor buffer version this result belongs to (0 for disk reads) */
  version: number
}

type CommitFile = {
  path: string
  additions: number
  deletions: number
  binary: boolean
}

export type CommitDetail = {
  sha: string
  shortSha: string
  author: string
  email: string
  authorTime: number
  commitTime: number
  subject: string
  body: string
  files: CommitFile[]
  additions: number
  deletions: number
  merge: boolean
}

type DiffLine = {
  /** context | add | del */
  kind: 'context' | 'add' | 'del'
  oldLine: number | null
  newLine: number | null
  /** Line content without the leading +/-/space marker */
  text: string
}

type DiffHunk = {
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  header: string
  lines: DiffLine[]
}

export type CommitFileDiff = {
  /** Path inside the introducing commit (blame origPath) */
  path: string
  renamedFrom: string | null
  additions: number
  deletions: number
  hunks: DiffHunk[]
  truncated: boolean
}

/**
 * Structured backend errors: Rust always serializes `{ code, params }`, where `code` is a stable
 * error code (with a message in the catalog) and `params` are interpolation values.
 * `code === 'message'` means raw text (git / formatter output) and is not translated.
 */
export type CodedError = { code: string; params: Record<string, string> }

function codedError(e: unknown): CodedError | null {
  if (!e || typeof e !== 'object') return null
  const code = (e as { code?: unknown }).code
  if (typeof code !== 'string' || !code) return null
  const raw = (e as { params?: unknown }).params
  const params: Record<string, string> = {}
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      params[key] = value === null || value === undefined ? '' : String(value)
    }
  }
  return { code, params }
}

/** Error code; use it to branch on kind, e.g. drop the cache when the dir is gone */
export function errorCode(e: unknown): string | null {
  return codedError(e)?.code ?? null
}

/** Single place to extract an error message */
export function errorText(e: unknown): string {
  const coded = codedError(e)
  if (coded) {
    // Output from external tools: show as-is
    if (coded.code === 'message') return coded.params.message ?? ''
    const key = `error.${coded.code}`
    if (hasMessage(key)) return t(key, coded.params)
    // Code missing from the catalog (old backend / not translated yet): prefer the backend text
    return coded.params.message || t('common.unknownError')
  }
  if (typeof e === 'string') return e
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object' && 'message' in e)
    return String((e as { message: unknown }).message)
  return t('common.unknownError')
}

export type TaskDefinition = {
  id: string
  label: string
  command: string
  source: string
  cwd?: string
}
export type GitNestedEntry = { path: string; url: string; branch: string; initialized: boolean }
export const api = {
  gitFileHistory: (
    root: string,
    rel: string,
    revision: string | null,
    offset: number,
    requestId: string,
  ) => invoke<GitFileHistoryPage>('git_file_history', { root, rel, revision, offset, requestId }),
  gitMarkResolved: (root: string, paths: string[]) =>
    invoke<void>('git_mark_resolved', { root, paths }),
  gitFlowInfo: (root: string, requestId: string) =>
    invoke<GitFlowInfo>('git_flow_info', { root, requestId }),
  gitFlowInitialize: (root: string, config: GitFlowConfig) =>
    invoke<void>('git_flow_initialize', { root, config }),
  gitFlowStart: (root: string, kind: GitFlowKind, name: string) =>
    invoke<void>('git_flow_start', { root, kind, name }),
  gitFlowFinish: (
    root: string,
    branch: string,
    kind: GitFlowKind,
    tag: string | null,
    deleteBranch: boolean,
  ) => invoke<void>('git_flow_finish', { root, branch, kind, tag, deleteBranch }),
  gitFlowClearPlan: (root: string) => invoke<void>('git_flow_clear_plan', { root }),
  gitLfsInfo: (root: string, requestId: string) =>
    invoke<GitLfsInfo>('git_lfs_info', { root, requestId }),
  gitLfsAction: (
    root: string,
    action: GitLfsAction,
    remote: string | null = null,
    revision: string | null = null,
    pattern: string | null = null,
  ) => invoke<void>('git_lfs_action', { root, action, remote, revision, pattern }),
  gitQuickLook: (
    root: string,
    rel: string,
    revision: string | null,
    staged: boolean,
    requestId: string,
  ) => invoke<void>('git_quick_look', { root, rel, revision, staged, requestId }),

  gitNestedList: (root: string, requestId: string, kind: 'submodule' | 'subtree') =>
    invoke<{ entries: GitNestedEntry[]; available: boolean }>('git_nested_list', {
      root,
      requestId,
      kind,
    }),
  gitNestedAction: (
    root: string,
    request: {
      kind: 'submodule' | 'subtree'
      action: string
      path: string
      url: string
      branch: string
      expectedHead: string
      expectedUrl: string | null
    },
  ) => invoke<string>('git_nested_action', { root, request }),
  gitPullSelection: (
    root: string,
    request: {
      remote: string
      expectedUrl: string
      remoteBranch: string
      localBranch: string
      expectedHead: string
      expectedLocalHead: string
      expectedCurrent: string
      identity: GitIdentity | null
      options?: Pick<GitPreferences, 'mergeAutoCommit' | 'mergeLog' | 'mergeNoFf' | 'pullRebase'>
    },
  ) => invoke<string>('git_pull_selection', { root, request }),
  gitAvatarUrl: (email: string) => invoke<string>('git_avatar_url', { email }),
  gitImageComparison: (
    root: string,
    requestId: string,
    rel: string,
    sha: string | null,
    parent: string | null,
    staged: boolean | null,
    limit: number,
  ) =>
    invoke<{
      mime: string
      before: { data: string | null; skipped: boolean }
      after: { data: string | null; skipped: boolean }
    }>('git_image_comparison', { root, requestId, rel, sha, parent, staged, limit }),
  chooseFile: (title: string) => invoke<string | null>('git_choose_file', { title }),
  openConfig: (path: string) => invoke<void>('git_open_config', { path }),
  gitFileExists: (root: string, rel: string, requestId: string) =>
    invoke<boolean>('git_file_exists', { root, rel, requestId }),
  gitOpenWith: (
    root: string,
    rel: string,
    revision: string | null,
    staged: boolean,
    requestId: string,
    title: string,
  ) => invoke<void>('git_open_with', { root, rel, revision, staged, requestId, title }),
  gitGlobalConfiguration: (requestId: string) =>
    invoke<GitGlobalConfiguration>('git_global_configuration', { requestId }),
  gitEditGlobalEntry: (key: string, value: string, remove = false) =>
    invoke<void>('git_edit_global_entry', { key, value, remove }),
  gitGlobalOptions: () => invoke<Record<string, string>>('git_global_options'),
  gitGlobalIdentity: () => invoke<GitIdentity>('git_global_identity'),
  gitSetGlobalOption: (key: string, value: string, scope: 'global' | 'system' = 'global') =>
    invoke<void>('git_set_global_option', { key, value, scope }),
  gitAuthentication: (root: string | null, requestId: string) =>
    invoke<GitAuthentication>('git_authentication', { root, requestId }),
  gitSaveCredential: (
    root: string | null,
    change: { url: string; username: string; password: string | null; remove: boolean },
  ) => invoke<void>('git_save_credential', { root, change }),
  gitTestCredential: (
    root: string | null,
    requestId: string,
    change: { url: string; username: string; password: string | null; remove: boolean },
  ) => invoke<void>('git_test_credential', { root, requestId, change }),
  gitSshAccounts: (requestId: string) =>
    invoke<import('../../hosted/accounts').SshAccount[]>('git_ssh_accounts', { requestId }),
  gitSshInfo: (root: string | null, requestId: string) =>
    invoke<GitSshInfo>('git_ssh_info', { root, requestId }),
  gitSetSshPaths: (paths: GitSshPaths, expectedCommand: string) =>
    invoke<void>('git_set_ssh_paths', { paths, expectedCommand }),
  gitRepairPreview: (root: string, requestId: string) =>
    invoke<GitRepairPreview>('git_repair_preview', { root, requestId }),
  gitRepairApply: (
    root: string,
    request: {
      expectedHead: string
      target: string
      expectedTargetHead: string
      locks: GitLock[]
      syncRemotes: boolean
      resetChanges: boolean
      confirmed: boolean
      resetPreview?: GitResetReturnPreview | null
    },
  ) => invoke<GitRepairResult>('git_repair_apply', { root, request }),
  gitDiagnose: (root: string) => invoke<GitLock[]>('git_diagnose', { root }),
  gitRemoveStaleLocks: (root: string, selected: GitLock[], confirmed: boolean) =>
    invoke<string[]>('git_remove_stale_locks', { root, selected, confirmed }),
  gitMenuUpdate: (state: {
    hasRoot: boolean
    busy: boolean
    operation: boolean
    canSkip: boolean
    conflicts: number
    labels: Record<string, string>
  }) => invoke<void>('git_menu_update', { state }),
  gitApplyLines: (
    root: string,
    rel: string,
    staged: boolean,
    action: 'stage' | 'unstage' | 'discard',
    expectedPatch: string,
    selected: { oldLine: number | null; newLine: number | null }[],
    snapshot?: string,
  ) =>
    invoke<void>('git_apply_lines', {
      root,
      rel,
      staged,
      action,
      expectedPatch,
      selected,
      snapshot,
    }),
  gitBranchTip: (root: string, name: string, requestId: string, kind?: 'local' | 'remote') =>
    invoke<string>('git_branch_tip', { root, name, requestId, ...(kind ? { kind } : {}) }),
  gitGraphLocate: (root: string, requestId: string, query: GitGraphQuery, sha: string) =>
    invoke<GitGraphPage | null>('git_graph_locate', { root, requestId, query, sha }),
  gitTrackingCommits: (
    root: string,
    requestId: string,
    branch: string,
    direction: GitTrackingDirection,
    offset: number,
    expectedSnapshot: string,
  ) =>
    invoke<GitTrackingPage>('git_tracking_commits', {
      root,
      requestId,
      branch,
      direction,
      offset,
      expectedSnapshot,
    }),
  gitExportArchive: (root: string, requestId: string, sha: string, title: string) =>
    invoke<boolean>('git_export_archive', { root, requestId, sha, title }),
  gitGraphPage: (root: string, requestId: string, query: GitGraphQuery) =>
    invoke<GitGraphPage>('git_graph_page', { root, requestId, query }),
  gitCodeSearch: (root: string, requestId: string, query: GitGraphQuery, regex: boolean) =>
    invoke<GitGraphPage>('git_code_search', { root, requestId, query, regex }),
  gitGraphDetail: (root: string, requestId: string, sha: string, includeLabels = false) =>
    invoke<GitGraphDetail>('git_graph_detail', { root, requestId, sha, includeLabels }),
  gitGraphFiles: (
    root: string,
    requestId: string,
    sha: string,
    parent: string | null,
    offset: number,
    limit: number,
  ) => invoke<GitGraphFiles>('git_graph_files', { root, requestId, sha, parent, offset, limit }),
  gitGraphDiff: (
    root: string,
    requestId: string,
    sha: string,
    parent: string | null,
    rel: string,
    ignoreWhitespace = false,
    includeEncoding = false,
  ) =>
    invoke<PreviewFormat & { patch: string; binary: boolean; truncated: boolean }>(
      'git_graph_diff',
      {
        root,
        requestId,
        sha,
        parent,
        rel,
        ignoreWhitespace,
        includeEncoding,
      },
    ),
  gitLineHistory: (query: LineHistoryQuery, requestId: string) =>
    invoke<LineHistoryResult>('git_line_history', { ...query, requestId }),
  gitGraphBlame: (
    root: string,
    requestId: string,
    sha: string | null,
    rel: string,
    light: boolean,
    staged = false,
  ) => invoke<GitFileBlame>('git_graph_blame', { root, requestId, sha, rel, light, staged }),
  gitCancelRead: (requestId: string) => invoke<void>('git_cancel_read', { requestId }),
  gitHistoryAction: (root: string, request: GitHistoryAction) =>
    invoke<string>('git_history_action', { root, request }),
  gitCheckoutTargets: (root: string, sha: string, requestId: string) =>
    invoke<{ name: string; kind: 'local' | 'remote' }[]>('git_checkout_targets', {
      root,
      sha,
      requestId,
    }),
  gitCheckoutBranches: (root: string, sha: string) =>
    invoke<string[]>('git_checkout_branches', { root, sha }),
  gitReturnPreview: (root: string, returnBranch: string | null) =>
    invoke<GitResetReturnPreview>('git_return_preview', { root, returnBranch }),
  gitResetReturn: (root: string, preview: GitResetReturnPreview, removeUntracked = false) =>
    invoke<string>('git_reset_return', { root, preview, removeUntracked }),
  gitBranchPage: (
    root: string,
    requestId: string,
    cursor = '',
    search = '',
    remoteOnly = false,
    expectedHead = '',
  ) =>
    invoke<GitBranchPage>('git_branch_page', {
      root,
      requestId,
      cursor,
      limit: 100,
      search,
      remoteOnly,
      expectedHead,
    }),
  gitRepositoryRefs: (root: string, requestId: string, includePush?: boolean) =>
    invoke<GitRepositoryRefs>('git_repository_refs', { root, requestId, includePush }),
  gitUpstreamPreview: (root: string, branch: string, tip: string, requestId: string) =>
    invoke<GitUpstreamPreview>('git_upstream_preview', { root, branch, tip, requestId }),
  gitSetUpstream: (root: string, branch: string, snapshot: string, target: GitUpstream | null) =>
    invoke<void>('git_set_upstream', { root, branch, snapshot, target }),
  gitActions: async () => normalizeGitActions(await invoke<GitActions>('git_actions')),
  gitSaveActions: async (actions: GitAction[], showOutput: boolean, revision: string) =>
    normalizeGitActions(
      await invoke<GitActions>('git_save_actions', { actions, showOutput, revision }),
    ),
  gitActionEnvironments: (root: string) =>
    invoke<GitActionEnvironments>('git_action_environments', { root }),
  gitSaveActionEnvironmentVariables: (
    root: string,
    scope: GitActionEnvironmentScopeName,
    variables: GitActionEnvironmentVariable[],
    revision: string,
  ) =>
    invoke<GitActionEnvironments>('git_save_action_environment_variables', {
      root,
      scope,
      variables,
      revision,
    }),
  gitTagPage: (
    root: string,
    requestId: string,
    offset: number,
    limit: number,
    search: string,
    sourceFilter: 'all' | 'local' | 'remote',
    light: boolean,
  ) =>
    invoke<{ tags: GitTag[]; hasMore: boolean }>('git_tag_page', {
      root,
      requestId,
      offset,
      limit,
      search,
      sourceFilter,
      light,
    }),
  gitTagSyncPreview: (root: string, remote: string, expectedUrl: string, requestId: string) =>
    invoke<GitTagSyncPreview>('git_tag_sync_preview', { root, remote, expectedUrl, requestId }),
  gitTagSyncExecute: (
    root: string,
    remote: string,
    expectedUrl: string,
    expectedFingerprint: string,
  ) => invoke<string>('git_tag_sync_execute', { root, remote, expectedUrl, expectedFingerprint }),
  gitPushTargets: (root: string, name: string, requestId: string) =>
    invoke<{ urls: string[]; snapshot: string }>('git_push_targets', { root, name, requestId }),
  gitCreateTag: (
    root: string,
    name: string,
    target: string,
    remote: string | null,
    expectedHead: string,
    expectedPush?: string,
  ) =>
    invoke<{ tag: GitTag; pushError: CodedError | null }>('git_create_tag', {
      root,
      name,
      target,
      remote,
      expectedHead,
      expectedPush,
    }),
  gitDeleteTags: (root: string, tags: GitTag[], deleteRemote: boolean) =>
    invoke<void>('git_delete_tags', { root, tags, deleteRemote }),
  gitTagAction: (
    root: string,
    tag: GitTag,
    action: 'checkout' | 'push',
    remote: string | null,
    expectedHead: string,
    expectedPush?: string,
  ) => invoke<string>('git_tag_action', { root, tag, action, remote, expectedHead, expectedPush }),
  gitStashAction: (root: string, sha: string, action: 'apply' | 'delete') =>
    invoke<string>('git_stash_action', { root, sha, action }),
  gitPushSelection: (root: string, request: GitPushSelection) =>
    invoke<{ output: string; trackingError: CodedError | null }>('git_push_selection', {
      root,
      request,
    }),
  gitDeleteSelection: (
    root: string,
    targets: GitRepositoryRef[],
    deleteRemote: boolean,
    force: boolean,
  ) =>
    invoke<{ completed: string[]; error: CodedError | null }>('git_delete_selection', {
      root,
      targets,
      deleteRemote,
      force,
    }),
  projectOpenDirectory: (root: string) => invoke<void>('project_open_directory', { root }),
  gitOpenDirectory: (root: string) => invoke<void>('git_open_directory', { root }),
  gitRevealFile: (root: string, rel: string) => invoke<void>('git_reveal_file', { root, rel }),
  gitOpenTerminal: (root: string) => invoke<void>('git_open_terminal', { root }),
  gitRebaseMessage: (root: string, requestId: string, sha: string) =>
    invoke<string>('git_rebase_message', { root, requestId, sha }),
  gitRebasePlan: (root: string, sha: string, limit: number) =>
    invoke<GitRebasePlan>('git_rebase_plan', { root, sha, limit }),
  gitExecuteRebase: (root: string, plan: GitRebasePlan) =>
    invoke<string>('git_execute_rebase', { root, plan }),
  gitStatus: (root: string, requestId?: string) =>
    invoke<GitStatus>('git_status', { root, requestId }),
  compareText: (left: string, right: string, requestId: string) =>
    invoke<string | null>('git_compare_text', { left, right, requestId }),
  gitDiff: (root: string, rel: string, staged: boolean) =>
    invoke<string>('git_diff', { root, rel, staged }),
  /** For side-by-side diff: patch with the whole file as context */
  gitDiffFull: (
    root: string,
    rel: string,
    staged: boolean,
    againstHead = false,
    preview = false,
    requestId?: string,
    ignoreWhitespace = false,
    includeEncoding = false,
  ) =>
    invoke<PreviewFormat & { patch: string; binary: boolean; truncated: boolean }>(
      'git_diff_full',
      {
        root,
        rel,
        staged,
        againstHead,
        preview,
        requestId,
        ignoreWhitespace,
        includeEncoding,
      },
    ),
  gitStage: (root: string, paths: string[], expectedChanges?: GitFile[]) =>
    invoke<void>('git_stage', { root, paths, expectedChanges }),
  gitUnstage: (root: string, paths: string[], expectedChanges?: GitFile[]) =>
    invoke<void>('git_unstage', { root, paths, expectedChanges }),
  gitDiscardSnapshot: (root: string, paths: string[]) =>
    invoke<string>('git_discard_snapshot', { root, paths }),
  gitDiscardChanges: (
    root: string,
    trackedPaths: string[],
    untrackedPaths: string[],
    expectedChanges: GitFile[],
    snapshot: string,
  ) =>
    invoke<GitDiscardResult>('git_discard_changes', {
      snapshot,
      root,
      trackedPaths,
      untrackedPaths,
      expectedChanges,
    }),
  gitDiscard: (root: string, paths: string[], fromIndex = false) =>
    invoke<void>('git_discard', { root, paths, fromIndex }),
  gitRemoveFiles: (root: string, paths: string[]) =>
    invoke<GitRemoveResult>('git_remove_files', { root, paths }),
  gitIgnoreFiles: (root: string, paths: string[]) =>
    invoke<void>('git_ignore_files', { root, paths }),
  gitSigningConfig: (root: string | null, requestId: string) =>
    invoke<GitSigningConfig>('git_signing_config', { root, requestId }),
  gitSigningKeys: (root: string | null, requestId: string) =>
    invoke<GitSigningKey[]>('git_signing_keys', { root, requestId }),
  gitSetSigningConfig: (
    root: string | null,
    config: Pick<GitSigningConfig, 'format' | 'key' | 'program'>,
    useGlobal = false,
  ) => invoke<GitSigningConfig>('git_set_signing_config', { root, ...config, useGlobal }),
  gitCommit: (root: string, message: string, options?: GitCommitOptions) =>
    invoke<GitCommitResult>('git_commit', { root, message, options }),
  gitIdentity: (root: string) => invoke<GitIdentityInfo>('git_identity', { root }),
  gitCommitHistory: (root: string) => invoke<GitCommitHistory>('git_commit_history', { root }),
  gitCommandHistory: (root: string) =>
    invoke<GitCommandHistoryEntry[]>('git_command_history', { root }),
  gitClearCommandHistory: (root: string) => invoke<number>('git_clear_command_history', { root }),
  gitLastMessage: (root: string) => invoke<string>('git_last_message', { root }),
  gitProjectPreferences: (root: string) =>
    invoke<GitPreferences>('git_project_preferences', { root }),
  gitSetProjectPreferences: (root: string, changes: Partial<GitPreferences>) =>
    invoke<GitPreferences>('git_set_project_preferences', { root, changes }),
  gitPreferences: () => invoke<GitPreferences>('git_preferences'),
  gitSetPreferences: (changes: Partial<GitPreferences>) =>
    invoke<GitPreferences>('git_set_preferences', { changes }),
  gitRemotes: (root: string, requestId?: string, namesOnly?: boolean) =>
    invoke<GitRemote[]>('git_remotes', { root, requestId, namesOnly }),
  gitRemoteDetails: (root: string, name: string, requestId: string) =>
    invoke<GitRemoteDetails>('git_remote_details', { root, name, requestId }),
  gitTestRemote: (root: string, name: string, snapshot: string, requestId: string) =>
    invoke<void>('git_test_remote', { root, name, snapshot, requestId }),
  gitSetRemote: (
    root: string,
    oldName: string | null,
    name: string,
    url: string,
    pushUrls?: string[],
    expectedSnapshot?: string,
  ) => invoke<void>('git_set_remote', { root, oldName, name, url, pushUrls, expectedSnapshot }),
  gitRemoveRemote: (root: string, name: string, expectedSnapshot?: string) =>
    invoke<void>('git_remove_remote', { root, name, expectedSnapshot }),
  gitSetIdentity: (root: string | null, useGlobal: boolean, identity: GitIdentity | null) =>
    invoke<void>('git_set_identity', { root, useGlobal, identity }),
  gitOpenRemote: (root: string, name?: string) => invoke<void>('git_open_remote', { root, name }),
  gitGlobalIgnore: () => invoke<string>('git_global_ignore'),
  gitClearGlobalIgnore: () => invoke<string>('git_clear_global_ignore'),
  gitChooseGlobalIgnore: (title: string) =>
    invoke<string | null>('git_choose_global_ignore', { title }),
  gitPrepareConfig: (root: string | null, scope: 'global' | 'local' | 'ignore' | 'global-ignore') =>
    invoke<string>('git_prepare_config', { root, scope }),
  gitStashList: (root: string, offset = 0) =>
    invoke<GitStashPage>('git_stash_list', { root, offset }),
  gitClearStash: (root: string) => invoke<void>('git_stash_clear', { root }),
  gitCleanupPreview: (
    root: string,
    kind: GitCleanupKind,
    force: boolean,
    requestId: string,
    organize?: boolean,
    baseRef?: string,
  ) =>
    invoke<GitCleanupPreview>('git_cleanup_preview', {
      root,
      kind,
      force,
      requestId,
      organize,
      baseRef,
    }),
  gitCleanupExecute: (root: string, preview: GitCleanupPreview) =>
    invoke<void>('git_cleanup_execute', { root, preview }),
  gitForcePush: (root: string, retrySnapshot?: string) =>
    invoke<string>('git_force_push', { root, retrySnapshot }),
  gitFetchBranch: (root: string, target: GitBranchTarget) =>
    invoke<string>('git_fetch_branch', { root, target }),
  gitPullBranch: (root: string, target: GitBranchTarget) =>
    invoke<string>('git_pull_branch', { root, target }),
  gitRenameBranch: (root: string, target: GitBranchTarget, name: string) =>
    invoke<string>('git_rename_branch', { root, target, name }),
  gitDeleteBranch: (root: string, target: GitBranchTarget, deleteRemote: boolean, force: boolean) =>
    invoke<GitBranchDeleteResult>('git_delete_branch', { root, target, deleteRemote, force }),
  gitMergePreview: (
    root: string,
    requestId: string,
    kind: GitBranchTarget['kind'] | 'commit',
    name: string,
  ) => invoke<GitMergePreviewResult>('git_merge_preview', { root, requestId, kind, name }),
  gitIntegrateBranch: (
    root: string,
    target: GitBranchTarget,
    rebase: boolean,
    identity?: GitIdentity | null,
    options?: GitMergeDialogOptions,
  ) => invoke<string>('git_integrate_branch', { root, target, rebase, identity, options }),
  /** Undo the last commit (soft reset); returns that commit's message and, when available, fresh status */
  gitUndoCommit: (root: string) => invoke<GitUndoResult>('git_undo_commit', { root }),
  /** Stash tracked index + worktree changes; untracked files stay in place */
  gitStash: (root: string, message?: string, identity?: GitIdentity | null, keepIndex = false) =>
    invoke<string>('git_stash', { root, message, identity, keepIndex }),
  /** Pop the latest stash; a conflict returns raw git output after partially applying it */
  gitStashPop: (root: string, sha?: string) => invoke<string>('git_stash_pop', { root, sha }),
  /** Number of stash entries, asked only when the more-actions menu opens */
  gitStashCount: (root: string) => invoke<number>('git_stash_count', { root }),
  /** `git reset --hard HEAD`: staged + unstaged tracked changes, untracked files kept */
  gitResetAll: (root: string, removeUntracked = false) =>
    invoke<void>('git_reset_all', { root, removeUntracked }),
  gitPull: (root: string, identity?: GitIdentity | null) =>
    invoke<string>('git_pull', { root, identity }),
  gitPush: (root: string, retrySnapshot?: string) =>
    invoke<string>('git_push', { root, retrySnapshot }),
  gitFetch: (
    root: string,
    options?:
      | GitFetchSource
      | {
          allRemotes: boolean
          temporary?: boolean
          prune: boolean
          storeTags: boolean
          remote: string
          expectedUrl: string
        },
  ) =>
    invoke<string>('git_fetch', {
      root,
      options: typeof options === 'object' ? options : undefined,
      background: options === 'background',
      refresh: options === 'refresh',
    }),
  gitBlame: (root: string, rel: string, contents: string | null = null, version = 0) =>
    invoke<BlameResult>('git_blame', { root, rel, contents, version }),
  gitCommitDetail: (root: string, sha: string) =>
    invoke<CommitDetail>('git_commit_detail', { root, sha }),
  /** Exact hunk of a file inside a commit; pass the blame origPath, not the current path */
  gitCommitFileDiff: (root: string, sha: string, path: string, line: number | null = null) =>
    invoke<CommitFileDiff>('git_commit_file_diff', { root, sha, path, targetLine: line }),
  /** Working-tree diff for uncommitted rows; null when the repository has no HEAD yet */
  gitWorkingTreeDiff: (root: string, rel: string) =>
    invoke<CommitFileDiff | null>('git_working_tree_diff', { root, rel }),
  gitBranches: (root: string, requestId?: string) =>
    invoke<GitBranches>('git_branches', { root, requestId }),
  gitWorktreeList: (root: string) => invoke<GitWorktreeRef[]>('git_worktree_list', { root }),
  gitCheckout: (root: string, branch: string, kind: string) =>
    invoke<string>('git_checkout', { root, branch, kind }),
  /** Create a branch from the current HEAD and switch to it */
  gitBranchCreate: (root: string, branch: string, checkout = true) =>
    invoke<string>('git_branch_create', { root, branch, checkout }),
  gitUnmerged: (root: string, rel: string) => invoke<boolean>('git_unmerged', { root, rel }),
  gitContinue: (
    root: string,
    message: string | null,
    identity?: GitIdentity | null,
    skipHooks = true,
    options?: { sign?: boolean; signOff?: boolean },
  ) => invoke<GitCommitResult>('git_continue', { root, message, identity, skipHooks, options }),
  gitAbort: (root: string) => invoke<string>('git_abort', { root }),
  gitSkip: (root: string) => invoke<string>('git_skip', { root }),
  gitConflictReset: (root: string, rel: string) =>
    invoke<void>('git_conflict_reset', { root, rel }),
  taskRun: (root: string, id: string, command: string, cwd = '', gitAction = false) =>
    invoke<void>('task_run', { root, id, command, cwd, gitAction }),
  taskStop: (id: string) => invoke<void>('task_stop', { id }),
  gitConflictStages: (root: string, rel: string, requestId: string) =>
    invoke<GitConflictStages>('git_conflict_stages', { root, rel, requestId }),
  gitConflictPreview: (root: string, rel: string, requestId: string) =>
    invoke<GitConflictPreview>('git_conflict_preview', { root, rel, requestId }),
  gitResolveConflict: (
    root: string,
    rel: string,
    strategy: 'ours' | 'theirs' | 'both',
    region?: GitConflictSelection,
    snapshot?: string,
  ) => invoke<void>('git_resolve_conflict', { root, rel, strategy, region, snapshot }),
}
