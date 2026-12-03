import type { DownloadManifest } from '../site/src/downloads.mjs'
export function publicReleaseUrl(repository: string, file: string, tag?: string): string
export function readPublicText(
  url: string,
  signal: AbortSignal,
  maximumBytes?: number,
): Promise<string>
export function publicDownloads(repository: string, signal: AbortSignal): Promise<DownloadManifest>
