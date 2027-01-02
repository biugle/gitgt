export type Platform = 'macos' | 'windows' | 'linux'
export type DownloadAsset = {
  name: string
  url: string
  size: number
  platform: Platform
  architecture: string
  format: string
  sha256?: string
}
export type DownloadManifest = {
  version: string | null
  notes: string
  notesByLanguage?: { en: string; zh: string }
  date: string
  assets: DownloadAsset[]
  local: boolean
}
export const EMPTY_DOWNLOADS: DownloadManifest
export function platformFromUserAgent(value: string): Platform | null
export function classifyAsset(
  name: string,
): Pick<DownloadAsset, 'platform' | 'architecture' | 'format'> | null
export function safeDownloadUrl(value: unknown, repository: string): string | null
export function githubRelease(value: unknown, repository: string): DownloadManifest
export function preferredAsset(
  manifest: DownloadManifest,
  platform: Platform,
): DownloadAsset | undefined
export function readManifest(value: unknown, repository: string): DownloadManifest
