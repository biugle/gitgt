import { nativeCall as invoke } from '../../../lib/api'
import type { api, GitGraphFiles, GitTrackingPage } from './ipc'

export type GitCompareTarget =
  { kind: 'commit' | 'local' | 'remote' | 'tag'; name: string } | { kind: 'worktree' }
export type GitComparison = { from: GitCompareTarget; to: GitCompareTarget }
export type GitComparisonMode = 'tips' | 'base'
export type GitComparisonHistory = {
  fromOnly: number
  toOnly: number
  commonBase: string | null
  baseIssue: 'multiple' | 'shallow' | 'unrelated' | null
}
export type GitComparisonPage = GitGraphFiles & {
  total: number
  added: number
  deleted: number
  fromOnly: number | null
  toOnly: number | null
  snapshot: string
  resolved: GitComparison
  /** The exclusive commit lists always use resolved. Only file previews start here. */
  mergeBase?: string | null
}

export const comparisonPageSize = 100
export const comparisonApi = {
  files: (
    root: string,
    requestId: string,
    comparison: GitComparison,
    offset = 0,
    snapshot = '',
    mode: GitComparisonMode = 'tips',
    options?: { skipCounts?: boolean },
  ) =>
    invoke<GitComparisonPage>('git_comparison_files', {
      root,
      requestId,
      comparison,
      offset,
      limit: comparisonPageSize,
      snapshot,
      mode,
      skipCounts: options?.skipCounts ?? false,
    }),
  history: (root: string, requestId: string, comparison: GitComparison) =>
    invoke<GitComparisonHistory>('git_comparison_history', { root, requestId, comparison }),
  commits: (
    root: string,
    requestId: string,
    comparison: GitComparison,
    side: 'from' | 'to',
    offset = 0,
  ) =>
    invoke<Pick<GitTrackingPage, 'commits' | 'hasMore'>>('git_comparison_commits', {
      root,
      requestId,
      comparison,
      side,
      offset,
    }),
  diff: (
    root: string,
    requestId: string,
    comparison: GitComparison,
    rel: string,
    ignoreWhitespace = false,
    includeEncoding = false,
  ) =>
    invoke<Awaited<ReturnType<typeof api.gitGraphDiff>>>('git_comparison_diff', {
      root,
      requestId,
      comparison,
      rel,
      ignoreWhitespace,
      includeEncoding,
    }),
  image: (root: string, requestId: string, comparison: GitComparison, rel: string, limit: number) =>
    invoke<Awaited<ReturnType<typeof api.gitImageComparison>>>('git_comparison_image', {
      root,
      requestId,
      comparison,
      rel,
      limit,
    }),
}
