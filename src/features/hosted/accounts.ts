import type { Account } from './model'
import type { GitAuthentication } from '../git/lib/ipc'

export const hosts = { github: 'github.com', gitee: 'gitee.com', gitlab: 'gitlab.com' }

/** Git names identify credential-helper records. Only the platform can resolve the actual login. */
export function gitAccount(
  address: string,
  username: string,
  known: Account[] = [],
): Account | undefined {
  if (!username || /[\r\n\0]/.test(address)) return
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.password ||
    url.username ||
    url.search ||
    url.hash
  )
    return
  const { host, pathname } = url
  const provider =
    host === hosts.github
      ? 'github'
      : host === hosts.gitee
        ? 'gitee'
        : /^(gitlab|git)\./.test(url.hostname) ||
            known.some((a) => a.provider === 'gitlab' && a.host === host)
          ? 'gitlab'
          : undefined
  if (!provider || pathname.length > 512) return
  // HTTP is only a local Git credential scope. Hosted requests always use HTTPS.
  const gitHttp = url.protocol === 'http:'
  if (
    gitHttp &&
    (provider !== 'gitlab' || /(?:^|\.)(?:github|gitee|gitlab)\.com(?:\.|$)/.test(url.hostname))
  )
    return
  return {
    provider,
    host,
    login: '',
    gitUsername: username,
    gitHttp: gitHttp || undefined,
    source: 'git',
    path: pathname === '/' ? undefined : pathname,
  }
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

export function gitCandidates(records: GitAuthentication['accounts'], known: Account[]) {
  const found: Account[] = []
  for (const entry of records) {
    if (!entry.stored) continue
    const candidate = gitAccount(entry.url, entry.username, known)
    if (
      candidate &&
      !known.some((a) => sameGitAccount(a, candidate)) &&
      !found.some((a) => sameGitAccount(a, candidate))
    )
      found.push(candidate)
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
