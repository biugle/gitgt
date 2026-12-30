import type { GitRemote, GitRepositoryRefs } from './ipc'

// A source can contain slashes. The longest configured prefix owns a tracking ref.
export function remoteForRef(name: string, remotes: readonly string[] | Set<string>) {
  if (remotes instanceof Set) {
    for (let i = name.lastIndexOf('/'); i > 0; i = name.lastIndexOf('/', i - 1)) {
      const prefix = name.slice(0, i)
      if (remotes.has(prefix)) return prefix
    }
    return undefined
  }
  let best: string | undefined
  for (const remote of remotes) {
    if (remote.length > (best?.length ?? 0) && name.startsWith(remote + '/')) best = remote
  }
  return best
}

export function branchOnRemote(
  name: string,
  remote: string,
  names?: readonly string[] | Set<string>,
) {
  if (!remote || !name.startsWith(remote + '/')) return ''
  if (names && remoteForRef(name, names) !== remote) return ''
  return name.slice(remote.length + 1)
}

export function branchesOnRemote(snapshot: GitRepositoryRefs | null, remote: string) {
  const tips = new Map<string, string>()
  const names = new Set(snapshot?.remotes.map((r) => r.name))
  for (const ref of snapshot?.refs ?? []) {
    if (ref.kind !== 'remote') continue
    const name = branchOnRemote(ref.name, remote, names)
    if (name) tips.set(name, ref.sha)
  }
  return tips
}

export type RemoteChange = { root: string; previous: string | null; name: string | null }
export function notifyRemoteChange(root: string, previous: string | null, name: string | null) {
  window.dispatchEvent(
    new CustomEvent<RemoteChange>('gitgt:remotes-changed', { detail: { root, previous, name } }),
  )
}

/** Follow a chain of renames even while the preceding refs read is still pending. */
export function watchRemoteChanges(
  root: string,
  selected: string | undefined,
  reload: (preferred?: string) => void,
) {
  let preferred = selected
  const sync = (event: Event) => {
    const change = (event as CustomEvent<RemoteChange>).detail
    if (change.root !== root) return
    if (change.previous === preferred) preferred = change.name ?? ''
    reload(preferred)
  }
  window.addEventListener('gitgt:remotes-changed', sync)
  return () => window.removeEventListener('gitgt:remotes-changed', sync)
}

/** Only the initial read chooses a default. A vanished destination needs a new explicit choice. */
export function resolveRemoteChoice(
  remotes: GitRemote[],
  current: string | undefined,
  preferred: string | undefined,
  initialDefault?: string,
) {
  const choice =
    preferred ??
    current ??
    (initialDefault || remotes.find((r) => r.name === 'origin')?.name || remotes[0]?.name)
  if (choice === undefined) return undefined
  return remotes.some((r) => r.name === choice) ? choice : ''
}

export function expectedFetchUrl(remote?: GitRemote) {
  return remote?.fetchSnapshot ?? remote?.url ?? ''
}

export function invalidPushTarget(remote?: GitRemote) {
  return Boolean(remote?.push && (!remote.push.urls.length || !remote.push.snapshot?.trim()))
}
