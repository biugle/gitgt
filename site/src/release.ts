import { githubRelease, readManifest } from './downloads.mjs'

export async function publishedDownloads(
  snapshot: ReturnType<typeof readManifest>,
  repository: string,
  request: () => Promise<unknown>,
): Promise<ReturnType<typeof readManifest>> {
  if (snapshot.local || !repository) return snapshot
  try {
    return githubRelease(await request(), repository)
  } catch (error) {
    if (snapshot.version || (error instanceof Error && error.message.endsWith('404')))
      return snapshot
    throw error
  }
}
