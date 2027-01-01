import { api } from './lib/api'
import { Resource } from '@tauri-apps/api/core'
import type { Update, DownloadEvent } from '@tauri-apps/plugin-updater'
import { selectReleaseNotes } from './shared/release-notes.mjs'
import type { UpdateState } from './lib/api'
type Host = {
  ready: () => boolean
  changed: (
    state: UpdateState,
    version: string,
    progress: string,
    date: string,
    notes: string,
  ) => void
  prepareInstall: () => Promise<string | undefined>
  failInstall: (requestId: string) => Promise<void>
  installPreparationFailed?: (error: unknown) => void
}
export class ShellUpdates {
  private update: Update | null = null
  private state: UpdateState = 'idle'
  private progress = ''
  private notesPayload = ''
  private disposed = false
  constructor(private host: Host) {}
  private changed() {
    if (!this.disposed)
      this.host.changed(
        this.state,
        this.update?.version ?? '',
        this.progress,
        this.date(),
        this.update ? this.notesPayload : '',
      )
  }
  private sharedNotes(): string {
    if (!this.update) return ''
    const raw = this.update.rawJson
    const variants = raw?.notesByLanguage
    const notesByLanguage =
      variants && typeof variants === 'object'
        ? Object.fromEntries(
            ['en', 'zh']
              .map((language) => {
                const value = (variants as Record<string, unknown>)[language]
                return [language, typeof value === 'string' ? value.slice(0, 16_000) : undefined]
              })
              .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
          )
        : undefined
    const rawNotes = raw?.notes
    const payload = {
      notes: (this.update.body || (typeof rawNotes === 'string' ? rawNotes : '')).slice(0, 40_000),
      ...(notesByLanguage ? { notesByLanguage } : {}),
    }
    // The native limit is in UTF-8 bytes, including JSON escaping.
    const encoded = JSON.stringify(payload)
    if (new TextEncoder().encode(encoded).length <= 131_072) return encoded
    payload.notes = payload.notes.slice(0, 10_000)
    if (notesByLanguage) {
      for (const key of Object.keys(notesByLanguage))
        notesByLanguage[key] = notesByLanguage[key]!.slice(0, 4500)
    }
    return JSON.stringify(payload)
  }
  notes(locale: string): string {
    return selectReleaseNotes(
      { ...this.update?.rawJson, notes: this.update?.body ?? this.update?.rawJson?.notes ?? '' },
      locale,
    )
  }
  date(): string {
    const value = this.update?.date ?? this.update?.rawJson?.pub_date
    return typeof value === 'string' ? value : ''
  }
  async check() {
    if (
      this.disposed ||
      !this.host.ready() ||
      ['checking', 'downloading', 'downloaded', 'installing'].includes(this.state)
    )
      return
    this.progress = ''
    this.state = 'checking'
    this.changed()
    try {
      if (this.update) {
        const previous = this.update
        this.update = null
        await previous.close()
      }
      const { check } = await import('@tauri-apps/plugin-updater')
      if (this.disposed) return
      const update = await check({ timeout: 15000 })
      if (this.disposed) {
        if (update) await update.close()
        return
      }
      this.update = update
      this.notesPayload = this.sharedNotes()
      this.state = update ? 'available' : 'current'
    } catch {
      this.state = 'error'
    }
    this.changed()
  }
  async download() {
    if (!this.update || this.state !== 'available' || this.disposed) return
    const update = this.update
    this.state = 'downloading'
    this.progress = ''
    this.changed()
    let downloaded = 0,
      total = 0,
      lastFeedback = -Infinity
    const progress = (event: DownloadEvent) => {
      if (this.disposed || this.state !== 'downloading' || this.update !== update) return
      if (event.event === 'Started') total = event.data.contentLength ?? 0
      if (event.event === 'Progress') downloaded += event.data.chunkLength
      const next = total
        ? `${Math.min(100, Math.round((downloaded / total) * 100))}%`
        : `${Math.round(downloaded / 1024)} KB`
      const now = performance.now()
      if (
        next === this.progress ||
        (event.event !== 'Finished' && next !== '100%' && now - lastFeedback < 100)
      )
        return
      this.progress = next
      lastFeedback = now
      this.changed()
    }
    try {
      // The check deadline is inherited by the SDK unless the download overrides it.
      await update.download(progress, { timeout: 300000 })
      if (this.disposed) {
        if (this.update === update) this.update = null
        // The SDK creates its downloaded-byte resource after the native call resolves. A close
        // during download may have run before that resource existed, so close once more here.
        await update.close().catch(() => {})
        return
      }
      this.state = 'downloaded'
    } catch {
      if (this.update === update) {
        this.update = null
        await update.close().catch(() => {})
      }
      this.progress = ''
      this.state = 'error'
    }
    this.changed()
  }
  async install() {
    const update = this.update
    if (!update || this.state !== 'downloaded' || this.disposed) return
    this.state = 'installing'
    this.changed()
    let installRequestId: string | undefined
    try {
      installRequestId = await this.host.prepareInstall()
    } catch (error) {
      if (this.disposed) return
      this.host.installPreparationFailed?.(error)
      this.state = 'downloaded'
      this.changed()
      return
    }
    if (this.disposed) {
      if (installRequestId) await this.host.failInstall(installRequestId).catch(() => {})
      return
    }

    try {
      await update.install()
      if (this.update === update) this.update = null
      // The native install command already closes the downloaded-bytes resource.
      // Update.close() would try to close that stale resource first and then skip
      // closing the Update resource, so release its public resource id directly.
      await new Resource(update.rid).close().catch(() => {})
      if ((await api.restart()) === false) throw new Error('Application restart deferred')
    } catch {
      if (installRequestId) await this.host.failInstall(installRequestId).catch(() => {})
      if (this.update === update) {
        this.update = null
        await update.close().catch(() => {})
      }
      this.state = 'error'
      this.changed()
    }
  }
  dispose() {
    this.disposed = true
    const update = this.update
    this.update = null
    if (update) void update.close().catch(() => {})
  }
}
