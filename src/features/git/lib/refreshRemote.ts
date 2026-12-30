import { branchMutation } from '../store/git'
import { api, type GitRemote, type GitPreferences } from './ipc'
import { expectedFetchUrl } from './remoteBranches'

/** Only an explicit dialog refresh fetches. Keep the user's usual Fetch scope unchanged. */
export function refreshRemote(root: string, remote: GitRemote, options?: GitPreferences) {
  return branchMutation(
    root,
    'fetch',
    async () => {
      const preferences = options ?? (await api.gitProjectPreferences(root))
      return api.gitFetch(root, {
        allRemotes: false,
        temporary: true,
        remote: remote.name,
        expectedUrl: expectedFetchUrl(remote),
        prune: preferences.fetchPrune,
        storeTags: preferences.fetchTags,
      })
    },
    false,
    true,
    undefined,
    { condition: 'FETCH' },
  )
}
