import type { Locale } from '../../shared/locale'
type Provider = 'github' | 'gitlab' | 'gitee' | 'gitea'
export type Account = {
  provider: Provider
  host: string
  login: string
  gitUsername?: string
  gitHttp?: boolean
  source?: 'git' | 'keychain'
  path?: string
}
export type Repo = { id: string; path: string }
// Only a verified repository response can opt subsequent reads into public access.
// The picker, saved project, fork parent and initial metadata lookup use bare Repo.
export type ReadRepo = Repo & { publicRead?: boolean }
export type RepositoryInfo = ReadRepo & {
  defaultBranch: string
  parent?: Repo
  preferParentIssues?: boolean
  publicParentIssues?: boolean
  visibility?: 'public' | 'private' | 'internal' | null
  description?: string
  archived?: boolean
  web: string
  ssh: string
  https: string
  writable: boolean
}
export type Ref = { name: string; sha: string; protected: boolean }
export type Commit = {
  sha: string
  parents: string[]
  title: string
  author: string
  date: string
  authorDate?: string
  email?: string
  committer?: string
  committerEmail?: string
  message?: string
  messageTruncated?: boolean
}
export type FileChange = {
  path: string
  oldPath?: string
  status: string
  patch?: string
  additions?: number
  deletions?: number
}
export type Changes = { files: FileChange[]; truncated: boolean; commits?: Commit[] }
export type Issue = {
  number: string
  title: string
  author: string
  date: string
  state: string
  web: string
  body?: string
  comments?: number
  publicRead?: boolean
}
export type Pull = Issue & {
  source: string
  target: string
  sha: string
  mergeable?: boolean
  draft?: boolean
  reviewers?: string[]
}
type Page<T> = { items: T[]; more: boolean; publicRead?: boolean }
export type RepositoryPage = Page<Repo> & {
  restricted?: boolean
  github?: { organizations: string[]; ownedTotal?: number; sso?: boolean }
}
export type TokenEntry = 'classic' | 'manage' | 'modern' | 'legacy'
export type Query = {
  publicIssues?: boolean
  light?: boolean
  path?: string
  tokenEntry?: TokenEntry
  account: Account
  accountId?: string
  repo?: ReadRepo
  web?: string
  targetSha?: string
  page?: number
  search?: string
  organization?: string
  publicOnly?: boolean
  ref?: string
  name?: string
  sha?: string
  source?: string
  target?: string
  number?: string
  title?: string
  body?: string
  filter?: 'mine' | 'review' | 'open' | 'closed'
  strategy?: 'merge' | 'squash' | 'rebase'
}
export type Results = {
  connect: Account
  test: Account
  disconnect: null
  organizations: Page<string> & { publicOnly?: boolean }
  repositories: RepositoryPage & { account: Account }
  repo: RepositoryInfo
  branches: Page<Ref>
  tags: Page<Ref>
  history: Page<Commit>
  commit: Changes
  blame: {
    truncated: boolean
    lines: string[]
    ranges: {
      startLine: number
      lineCount: number
      sha: string
      author: string
      date: string
      email: string
      summary: string
    }[]
  }
  compare: Changes
  pulls: Page<Pull>
  pull: Pull
  changes: Changes
  issues: Page<Issue>
  issue: Issue
  issueComments: Page<{ id: string; author: string; date: string; body: string }>
  createBranch: null
  createTag: null
  deleteBranch: null
  deleteTag: null
  createPull: Pull
  merge: null
  close: null
  reopen: null
  approve: null
  comment: null
  zip: boolean
  open: null
  tokenPage: TokenEntry | null
  revealToken: string
  mergeBranch: null
}
export type HostedOptions = {
  presentation?: {
    fontSize: number
    graphDensity: unknown
    gitSyntaxHighlight?: boolean
    builtinTextEditor?: boolean
    showFileEncoding?: boolean
  }
  account: Account
  repo: Repo
  locale: Locale
  onRepo: (info: RepositoryInfo) => void
  onClone: (info: RepositoryInfo) => void
  onLocal?: () => void
  onAuth: () => void
}
