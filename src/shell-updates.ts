import { api } from './lib/api'
import type { Update, DownloadEvent } from '@tauri-apps/plugin-updater'
import { selectReleaseNotes } from './shared/release-notes.mjs'
export type UpdateState =
  | 'idle'
  | 'checking'
  | 'current'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error'
type Host = {
  ready: () => boolean
  changed: (state: UpdateState, version: string, progress: string) => void
  flush: () => Promise<void>
  wait: () => Promise<void>
}
export class ShellUpdates {
  private update: Update | null = null
  private state: UpdateState = 'idle'
  private progress = ''
  private disposed = false
  constructor(private host: Host) {}
  private changed() {
    if (!this.disposed) this.host.changed(this.state, this.update?.version ?? '', this.progress)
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
  showProgress(root: HTMLElement, label: string) {
    if (this.disposed || this.state !== 'downloading') return
    for (const button of root.querySelectorAll<HTMLButtonElement>(
      '[data-update],.statusbar [data-install-update]',
    )) {
      button.hidden = false
      button.disabled = true
      button.textContent = label
      button.title = label
    }
    root.querySelector('.update-dot')?.remove()
  }
  async check() {
    if (
      this.disposed ||
      !this.host.ready() ||
      ['checking', 'downloading', 'downloaded', 'installing'].includes(this.state)
    )
      return
    this.state = 'checking'
    this.changed()
    try {
      if (this.update) {
        await this.update.close()
        this.update = null
      }
      const { check } = await import('@tauri-apps/plugin-updater')
      const update = await check({ timeout: 15000 })
      if (this.disposed) {
        if (update) await update.close()
        return
      }
      this.update = update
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
        await update.close().catch(() => {})
        return
      }
      this.state = 'downloaded'
    } catch {
      this.state = 'error'
    }
    this.changed()
  }
  async install() {
    if (!this.update || this.state !== 'downloaded' || this.disposed) return
    this.state = 'installing'
    this.changed()
    try {
      await this.host.flush()
      await this.host.wait()
      await api.flushPreferences()
      await this.update.install()
      await api.restart()
    } catch {
      this.state = 'error'
      this.changed()
    }
  }
  dispose() {
    this.disposed = true
    if (this.update) void this.update.close().catch(() => {})
  }
}
