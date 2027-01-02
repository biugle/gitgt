import type { Account } from './model'
import type { GitAuthentication } from '../git/lib/ipc'

export const platforms = { github: 'GitHub', gitee: 'Gitee', gitlab: 'GitLab', gitea: 'Gitea' }
export const hosts = {
  github: 'github.com',
  gitee: 'gitee.com',
  gitlab: 'gitlab.com',
  gitea: 'gitea.com',
}
export const newPlatformAccount: Account = { provider: 'github', host: '', login: '' }
const reserved = /(?:^|\.)(?:github|gitee|gitlab)\.com(?:\.|$)/

// Accept the server base URL, not an API endpoint. Never let URL normalization
// erase path boundaries, credentials or an explicitly insecure scheme.
export function platformHost(provider: Account['provider'], address: string) {
  if (provider === 'github' || provider === 'gitee') return hosts[provider]
  const raw = address
    .trim()
    .replace(/^https:\/\//i, '')
    .replace(/\/$/, '')
  const [authority, ...parts] = raw.split('/')
  if (
    !/^[a-z\d.-]+(?::\d+)?$/i.test(authority) ||
    parts.some((v) => v === '.' || v === '..' || !/^[a-z\d._~-]+$/i.test(v))
  )
    return ''
  try {
    const url = new URL('https://' + raw)
    if (
      !url.hostname ||
      url.port === '0' ||
      (provider === 'gitlab' && url.pathname !== '/') ||
      (reserved.test(url.hostname) && !(provider === 'gitlab' && url.host === hosts.gitlab))
    )
      return ''
    const result = url.host + (url.pathname === '/' ? '' : url.pathname)
    return result.length <= 260 ? result : ''
  } catch {
    return ''
  }
}

export function helperSuffix(a: Account) {
  const prefix = a.host.indexOf('/')
  return (a.path ?? '').slice(prefix < 0 ? 0 : a.host.length - prefix)
}

/** Git names identify credential-helper records. Only the platform can resolve the actual login. */
export function gitAccounts(address: string, username: string, known: Account[] = []): Account[] {
  if (!username || /[\r\n\0]/.test(address)) return []
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return []
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.password ||
    url.username ||
    url.search ||
    url.hash ||
    url.pathname.length > 512
  )
    return []
  const { host, pathname } = url
  // HTTP is only a local Git credential scope. Hosted requests always use HTTPS.
  const gitHttp = url.protocol === 'http:'
  if (gitHttp && reserved.test(url.hostname)) return []
  const candidate = (provider: Account['provider'], base = host): Account => ({
    provider,
    host: base,
    login: '',
    gitUsername: username,
    gitHttp: gitHttp || undefined,
    source: 'git',
    path: pathname === '/' ? undefined : pathname,
  })
  if (host === hosts.github) return [candidate('github')]
  if (host === hosts.gitee) return [candidate('gitee')]
  if (url.hostname === hosts.gitlab) return [candidate('gitlab')]
  // Resolve the most specific previously verified installation. A path-scoped
  // credential on /team cannot authorize a sibling instance under /team2.
  const addressPath = host + pathname
  const matches = known.filter(
    (a) =>
      (a.provider === 'gitlab' || a.provider === 'gitea') &&
      (addressPath === a.host || addressPath.startsWith(a.host + '/')),
  )
  if (matches.length) {
    const length = Math.max(...matches.map((a) => a.host.length))
    return matches
      .filter(
        (a, i) =>
          a.host.length === length &&
          matches.findIndex((b) => a.provider === b.provider && a.host === b.host) === i,
      )
      .map((a) => candidate(a.provider, a.host))
  }
  if (reserved.test(url.hostname) || known.some((a) => a.host.startsWith(host + '/'))) return []
  if (host === hosts.gitea || url.hostname.startsWith('gitea.')) return [candidate('gitea')]
  if (url.hostname.startsWith('gitlab.')) return [candidate('gitlab')]
  // The prefix "git." doesn't identify the service. Offer explicit choices
  // without probing either API or persisting an unverified assumption.
  return url.hostname.startsWith('git.') ? [candidate('gitlab'), candidate('gitea')] : []
}

export function sameGitAccount(a: Account, b: Account) {
  return (
    a.source === 'git' &&
    b.source === 'git' &&
    a.provider === b.provider &&
    a.host === b.host &&
    (a.gitUsername ?? a.login) === (b.gitUsername ?? b.login) &&
    a.path === b.path &&
    !!a.gitHttp === !!b.gitHttp
  )
}

function gitCandidates(records: GitAuthentication['accounts'], known: Account[]) {
  const found: Account[] = []
  for (const entry of records) {
    if (!entry.stored) continue
    for (const candidate of gitAccounts(entry.url, entry.username, known)) {
      if (
        !known.some((a) => sameGitAccount(a, candidate)) &&
        !found.some((a) => sameGitAccount(a, candidate))
      )
        found.push(candidate)
    }
  }
  return found
}

export type SshAccount = Pick<Account, 'host' | 'provider' | 'login'>

export function sameLogin(a: Account, b: Account) {
  const name = (v: Account) =>
    (v.login || (!v.path && !v.gitHttp && v.gitUsername) || '').toLowerCase()
  return a.provider === b.provider && a.host === b.host && !!name(a) && name(a) === name(b)
}

export function uniqueAccounts<T extends Account>(items: T[], selected?: T) {
  const result: T[] = []
  for (const a of items) {
    const i = result.findIndex((b) => sameLogin(a, b))
    if (i < 0) result.push(a)
    else if (a === selected || (result[i] !== selected && a.source === 'keychain')) result[i] = a
  }
  return result
}

async function discover<T>(
  signal: AbortSignal,
  read: (api: typeof import('../git/lib/ipc').api, id: string) => Promise<T[]>,
) {
  const { api } = await import('../git/lib/ipc')
  if (signal.aborted) return []
  const id = 'hosted-auth:' + crypto.randomUUID()
  const cancel = () => void api.gitCancelRead(id).catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  try {
    return await read(api, id)
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export function discoverGitAccounts(known: Account[], signal: AbortSignal) {
  return discover(signal, async (api, id) =>
    gitCandidates((await api.gitAuthentication(null, id)).accounts, known),
  )
}

export function discoverSshAccounts(signal: AbortSignal) {
  return discover(signal, (api, id) => api.gitSshAccounts(id)).catch(() => [])
}
