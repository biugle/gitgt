import { remoteForRef } from './remoteBranches'
import { api, type GitRepositoryRefs } from './ipc'

/** Fetch and Pull need both results. A settings failure also abandons the refs read. */
export function readFetchOptions(root: string) {
  const id = `fetch-options:${crypto.randomUUID()}`
  let pending = true
  const cancel = () => {
    if (!pending) return
    pending = false
    void api.gitCancelRead(id).catch(() => {})
  }
  const refs = api.gitRepositoryRefs(root, id).finally(() => {
    pending = false
  })
  const result = Promise.all([refs, api.gitProjectPreferences(root)]).catch((error) => {
    cancel()
    throw error
  })
  return { result, cancel }
}

export function defaultFetchRemote(refs: GitRepositoryRefs) {
  if (refs.defaultFetchRemote !== undefined) return refs.defaultFetchRemote
  const upstream = refs.refs.find(
    (ref) => ref.kind === 'local' && ref.name === refs.current,
  )?.upstream
  return (
    remoteForRef(
      upstream ?? '',
      refs.remotes.map((item) => item.name),
    ) ??
    refs.remotes.find((item) => item.name === 'origin')?.name ??
    refs.remotes[0]?.name ??
    ''
  )
}
