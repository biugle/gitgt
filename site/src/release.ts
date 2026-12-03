import { githubRelease, readManifest } from './downloads.mjs'
import { compareVersions } from '../../scripts/versions.mjs'

export async function publishedDownloads(
  snapshot: ReturnType<typeof readManifest>,
  repository: string,
  request: () => Promise<unknown>,
  published?: () => Promise<unknown>,
): Promise<ReturnType<typeof readManifest>> {
  if (snapshot.local || !repository) return snapshot
  const current = (candidate: ReturnType<typeof readManifest>) =>
    snapshot.version &&
    candidate.version &&
    compareVersions(snapshot.version, candidate.version) > 0
      ? snapshot
      : candidate
  if (published) {
    try {
      const manifest = readManifest(await published(), repository)
      if (
        manifest.version &&
        !manifest.local &&
        !manifest.version.split('+')[0].includes('-') &&
        manifest.assets.length
      )
        return current(manifest)
    } catch {
      /* Static hosting and transient errors retain the GitHub/snapshot fallback. */
    }
  }
  try {
    return current(githubRelease(await request(), repository))
  } catch (error) {
    if (snapshot.version || (error instanceof Error && error.message.endsWith('404')))
      return snapshot
    throw error
  }
}
