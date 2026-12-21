import { native } from './lib/api'
import type {
  UpdateActionDecision,
  UpdateCoordinatorSnapshot,
  UpdateStatus,
  UpdateStatusEvent,
} from './lib/api'
import { updateApi } from './lib/update-api'
import { selectReleaseNotes } from './shared/release-notes.mjs'
import type { ShellUpdates } from './shell-updates'

type UpdateAction = 'automatic-check' | 'check' | 'download' | 'install'
type UpdateOwnerReleasedEvent = { shouldRecheck: boolean }
type UpdateInstallPrepareEvent = { requestId: string; owner: string }
type UpdateInstallReadyEvent = { requestId: string; window: string; ready: boolean }

type PendingUpdateInstall = {
  requestId: string
  expected?: Set<string>
  acknowledgements: Map<string, boolean>
  timer?: ReturnType<typeof setTimeout>
  settle?: (error?: Error) => void
}

export type UpdateRuntimeHost = {
  signal: AbortSignal
  ready: () => boolean
  active: () => boolean
  checkOnLaunch: () => boolean
  downloadAutomatically: () => boolean
  inSettings: () => boolean
  canPrepareInstall: () => boolean
  pendingSave: () => Promise<void>
  waitForRepositoryIdle: (signal: AbortSignal) => Promise<void>
  flushPreferences: () => Promise<unknown>
  saveFailed: () => boolean
  setInstallPreparing: (preparing: boolean) => void
  isExpectedPreparationBlock: (error: unknown) => boolean
  statusChanged: (status: UpdateStatus) => void
  reportFailure: (error: unknown, source: string) => void
}

const emptyStatus = (): UpdateStatus => ({
  state: 'idle',
  version: '',
  progress: '',
  date: '',
  notes: '',
})

function waitForPreparation<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted)
    return Promise.reject(new Error('Update installation preparation was cancelled'))
  return new Promise((resolve, reject) => {
    let settled = false
    const cleanup = () => signal.removeEventListener('abort', abort)
    const finish = (failed: boolean, value?: T, error?: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      if (failed) reject(error)
      else resolve(value as T)
    }
    const abort = () =>
      finish(true, undefined, new Error('Update installation preparation was cancelled'))
    signal.addEventListener('abort', abort, { once: true })
    promise.then(
      (value) => finish(false, value),
      (error) => finish(true, undefined, error),
    )
    if (signal.aborted) abort()
  })
}

export class UpdateRuntime {
  private currentStatus = emptyStatus()
  private updater: ShellUpdates | undefined
  private updaterLoading: Promise<ShellUpdates> | undefined
  private automaticCheck: Promise<void> | undefined
  private lastAutomaticCheckAt = Number.NEGATIVE_INFINITY
  private readonly automaticCheckCooldownMs = 5 * 60 * 1000
  private owner = !native
  private coordinatorReady = false
  private coordinatorSetup: Promise<void> | undefined
  private statusPublish: Promise<void> = Promise.resolve()
  private installPreparing = false
  private eventUnlisteners: Array<() => void> = []
  private pendingInstall: PendingUpdateInstall | undefined
  private readonly pendingWindowPreparations = new Map<string, AbortController>()
  private disposed = false

  constructor(private readonly host: UpdateRuntimeHost) {}

  get isOwner(): boolean {
    return this.owner
  }

  notes(locale: string): string {
    if (this.owner && this.updater) return this.updater.notes(locale)
    if (!this.currentStatus.notes) return ''
    try {
      return selectReleaseNotes(JSON.parse(this.currentStatus.notes), locale)
    } catch {
      return this.currentStatus.notes
    }
  }

  showProgress(root: HTMLElement, label: string) {
    if (this.disposed || this.currentStatus.state !== 'downloading') return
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
  async start(): Promise<void> {
    if (this.disposed || !this.host.active() || !this.host.ready()) return
    await this.ensureCoordinator()
    if (this.host.checkOnLaunch() || this.host.inSettings()) this.checkAutomatically()
  }

  private setInstallPreparing(preparing: boolean): void {
    this.installPreparing = preparing
    this.host.setInstallPreparing(preparing)
  }

  private async waitForWindowInstallReady(signal: AbortSignal): Promise<void> {
    if (!this.host.active() || !this.host.canPrepareInstall())
      throw new Error('This application window is not ready to install')
    await waitForPreparation(this.host.pendingSave(), signal)
    await this.host.waitForRepositoryIdle(signal)
    await waitForPreparation(this.host.flushPreferences(), signal)
    await waitForPreparation(
      import('./lib/native-operation-idle').then(({ waitForNativeOperationsIdle }) =>
        waitForNativeOperationsIdle(signal),
      ),
      signal,
    )
    if (
      signal.aborted ||
      !this.host.active() ||
      !this.host.canPrepareInstall() ||
      this.host.saveFailed()
    )
      throw new Error('This application window could not save its state')
  }

  private abortWindowPreparations(): void {
    for (const controller of this.pendingWindowPreparations.values()) controller.abort()
  }

  private applyStatus(status: UpdateStatus | UpdateStatusEvent): void {
    if (this.disposed || this.host.signal.aborted) return
    if (status.state !== 'installing') this.abortWindowPreparations()
    this.currentStatus = {
      ...this.currentStatus,
      ...status,
      notes: typeof status.notes === 'string' ? status.notes : this.currentStatus.notes,
    }
    this.setInstallPreparing(status.state === 'installing')
    this.host.statusChanged({ ...this.currentStatus })
  }

  private publishOwnedStatus(status: UpdateStatus): void {
    if (!native || !this.coordinatorReady || !this.owner || status.state === 'installing') return
    this.statusPublish = this.statusPublish
      .catch(() => {})
      .then(async () => {
        if (!this.owner || this.disposed || this.host.signal.aborted) return
        await updateApi.publish(status.state === 'downloading' ? { ...status, notes: '' } : status)
      })
      .catch((error) => {
        if (!this.disposed && !this.host.signal.aborted)
          this.host.reportFailure(error, 'update-status')
      })
  }

  private evaluateInstallBarrier(pending: PendingUpdateInstall): void {
    if (!pending.expected || !pending.settle) return
    for (const [label, ready] of pending.acknowledgements) {
      if (pending.expected.has(label) && !ready) {
        pending.settle(new Error('An application window could not be prepared for installation'))
        return
      }
    }
    if ([...pending.expected].every((label) => pending.acknowledgements.get(label) === true))
      pending.settle()
  }

  private receiveInstallReady(event: UpdateInstallReadyEvent): void {
    const pending = this.pendingInstall
    if (!pending || pending.requestId !== event.requestId) return
    pending.acknowledgements.set(event.window, event.ready)
    this.evaluateInstallBarrier(pending)
  }

  private waitForInstallBarrier(pending: PendingUpdateInstall): Promise<void> {
    return new Promise((resolve, reject) => {
      pending.settle = (error) => {
        if (pending.timer) clearTimeout(pending.timer)
        pending.settle = undefined
        if (error) reject(error)
        else resolve()
      }
      pending.timer = setTimeout(
        () =>
          pending.settle?.(new Error('Timed out waiting for application windows to become idle')),
        60_000,
      )
      this.evaluateInstallBarrier(pending)
    })
  }

  private async prepareAllWindowsForInstall(): Promise<string> {
    await this.statusPublish
    if (this.disposed || this.host.signal.aborted) throw new Error('Application window closed')
    const requestId = crypto.randomUUID()
    const pending: PendingUpdateInstall = {
      requestId,
      acknowledgements: new Map(),
    }
    this.pendingInstall = pending
    try {
      const labels = await updateApi.beginInstall(requestId)
      if (this.disposed || this.host.signal.aborted) throw new Error('Application window closed')
      pending.expected = new Set(labels)
      await this.waitForInstallBarrier(pending)
      await updateApi.confirmInstall(requestId)
      return requestId
    } catch (error) {
      const confirmed = await updateApi.failInstall(requestId).then(
        () => true,
        () => false,
      )
      if (!confirmed) await updateApi.cancelInstall(requestId).catch(() => {})
      throw error
    } finally {
      if (pending.timer) clearTimeout(pending.timer)
      if (this.pendingInstall === pending) this.pendingInstall = undefined
    }
  }

  private async prepareWindowForInstall(event: UpdateInstallPrepareEvent): Promise<void> {
    if (this.disposed || this.host.signal.aborted) return
    const controller = new AbortController()
    this.pendingWindowPreparations.set(event.requestId, controller)
    const abortOnClose = () => controller.abort()
    this.host.signal.addEventListener('abort', abortOnClose, { once: true })
    if (this.host.signal.aborted) controller.abort()
    this.setInstallPreparing(true)
    let ready = false
    try {
      await this.waitForWindowInstallReady(controller.signal)
      ready = true
    } catch (error) {
      if (
        !controller.signal.aborted &&
        !this.host.signal.aborted &&
        !this.host.isExpectedPreparationBlock(error)
      )
        this.host.reportFailure(error, 'update-install-prepare')
    }
    if (controller.signal.aborted || this.host.signal.aborted) {
      this.host.signal.removeEventListener('abort', abortOnClose)
      if (this.pendingWindowPreparations.get(event.requestId) === controller)
        this.pendingWindowPreparations.delete(event.requestId)
      return
    }
    try {
      await updateApi.acknowledgeInstall(event.requestId, ready)
    } catch (error) {
      if (!controller.signal.aborted && !this.host.signal.aborted)
        this.host.reportFailure(error, 'update-install-acknowledge')
    } finally {
      this.host.signal.removeEventListener('abort', abortOnClose)
      if (this.pendingWindowPreparations.get(event.requestId) === controller)
        this.pendingWindowPreparations.delete(event.requestId)
    }
  }

  private async claimAfterOwnerReleased(event: UpdateOwnerReleasedEvent): Promise<void> {
    if (this.disposed || this.host.signal.aborted) return
    try {
      const snapshot = await updateApi.claimOwner()
      if (this.disposed || this.host.signal.aborted) {
        await updateApi.releaseOwner().catch(() => {})
        return
      }
      this.owner = snapshot.isOwner
      this.applyStatus(snapshot.status)
      if (
        this.owner &&
        (event.shouldRecheck || this.host.checkOnLaunch() || this.host.inSettings())
      )
        this.checkAutomatically()
    } catch (error) {
      this.host.reportFailure(error, 'update-owner')
    }
  }

  private async ensureCoordinator(): Promise<void> {
    if (!native || !this.host.ready()) {
      this.owner = !native
      this.coordinatorReady = true
      return
    }
    if (!this.coordinatorSetup) {
      this.coordinatorSetup = (async () => {
        // Tauri's default Any subscription also receives other windows' targeted events.
        const { listen: subscribe } = await import('@tauri-apps/api/event')
        const target = (await import('@tauri-apps/api/window')).getCurrentWindow().label
        const listen = <T>(
          name: string,
          handler: import('@tauri-apps/api/event').EventCallback<T>,
        ) => subscribe<T>(name, handler, { target })
        const unlisteners: Array<() => void> = []
        try {
          unlisteners.push(
            await listen<UpdateStatusEvent>('shell-update-state', (event) =>
              this.applyStatus(event.payload),
            ),
          )
          unlisteners.push(
            await listen<string>('shell-update-action', (event) => {
              if (!this.owner || this.installPreparing) return
              void this.performUpdateAction(event.payload as 'check' | 'download' | 'install')
            }),
          )
          unlisteners.push(
            await listen<UpdateOwnerReleasedEvent>('shell-update-owner-released', (event) => {
              void this.claimAfterOwnerReleased(event.payload)
            }),
          )
          unlisteners.push(
            await listen<UpdateInstallPrepareEvent>('shell-update-install-prepare', (event) => {
              void this.prepareWindowForInstall(event.payload)
            }),
          )
          unlisteners.push(
            await listen<UpdateInstallReadyEvent>('shell-update-install-ready', (event) =>
              this.receiveInstallReady(event.payload),
            ),
          )
          if (this.disposed || this.host.signal.aborted) {
            unlisteners.forEach((unlisten) => unlisten())
            return
          }
          this.eventUnlisteners = unlisteners
          const snapshot: UpdateCoordinatorSnapshot = await updateApi.claimOwner()
          if (this.disposed || this.host.signal.aborted) {
            unlisteners.forEach((unlisten) => unlisten())
            await updateApi.releaseOwner().catch(() => {})
            return
          }
          this.owner = snapshot.isOwner
          this.coordinatorReady = true
          this.applyStatus(snapshot.status)
        } catch (error) {
          unlisteners.forEach((unlisten) => unlisten())
          this.eventUnlisteners = []
          throw error
        }
      })().catch((error) => {
        this.coordinatorSetup = undefined
        throw error
      })
    }
    await this.coordinatorSetup
  }

  private reportFailure(error: unknown, source: string): void {
    if (this.disposed || this.host.signal.aborted) return
    this.currentStatus = { ...this.currentStatus, state: 'error' }
    this.setInstallPreparing(false)
    this.host.reportFailure(error, source)
  }

  private getUpdates(): Promise<ShellUpdates> {
    if (this.updater) return Promise.resolve(this.updater)
    return (this.updaterLoading ??= import('./shell-updates')
      .then(
        ({ ShellUpdates }) =>
          new ShellUpdates({
            ready: () => this.host.ready(),
            changed: (state, version, progress, date, notes) => {
              if (this.disposed || this.host.signal.aborted) return
              const status: UpdateStatus = { state, version, progress, date, notes }
              this.currentStatus = status
              this.setInstallPreparing(state === 'installing')
              if (state !== 'installing') this.publishOwnedStatus(status)
              this.host.statusChanged(status)
            },
            prepareInstall: async () => {
              if (native && this.host.ready() && this.coordinatorReady && this.owner)
                return this.prepareAllWindowsForInstall()
              const controller = new AbortController()
              const abortOnClose = () => controller.abort()
              this.host.signal.addEventListener('abort', abortOnClose, { once: true })
              if (this.host.signal.aborted) controller.abort()
              try {
                await this.waitForWindowInstallReady(controller.signal)
                return undefined
              } finally {
                this.host.signal.removeEventListener('abort', abortOnClose)
              }
            },
            failInstall: (requestId) => updateApi.failInstall(requestId),
            installPreparationFailed: (error) => {
              this.host.reportFailure(error, 'update-install-prepare')
            },
          }),
      )
      .then((updater) => {
        if (this.disposed || this.host.signal.aborted) updater.dispose()
        else this.updater = updater
        return updater
      })
      .catch((error) => {
        this.updaterLoading = undefined
        throw error
      }))
  }

  private async performUpdateAction(action: 'check' | 'download' | 'install'): Promise<void> {
    if (!this.owner || this.installPreparing || this.disposed || !this.host.active()) return
    try {
      const updater = await this.getUpdates()
      if (this.disposed || !this.host.active()) return
      if (action === 'check') {
        await updater.check()
        if (this.currentStatus.state === 'available' && this.host.downloadAutomatically())
          await updater.download()
        if (!native) {
          if (this.currentStatus.state === 'error')
            this.lastAutomaticCheckAt = Number.NEGATIVE_INFINITY
          else if (!['idle', 'checking'].includes(this.currentStatus.state))
            this.lastAutomaticCheckAt = Date.now()
        }
      } else if (action === 'download') {
        await updater.download()
        if (!native && this.currentStatus.state === 'error')
          this.lastAutomaticCheckAt = Number.NEGATIVE_INFINITY
      } else await updater.install()
    } catch (error) {
      this.reportFailure(error, 'update-' + action)
    }
  }

  async request(action: UpdateAction): Promise<void> {
    if (!this.host.ready() || this.disposed || !this.host.active()) return
    try {
      if (native) {
        await this.ensureCoordinator()
        if (this.disposed || this.host.signal.aborted) return
        const decision: UpdateActionDecision = await updateApi.routeAction(action)
        if (decision !== 'execute' || this.disposed || this.host.signal.aborted) return
        if (!this.owner) {
          const snapshot: UpdateCoordinatorSnapshot = await updateApi.claimOwner()
          if (this.disposed || this.host.signal.aborted) {
            await updateApi.releaseOwner().catch(() => {})
            return
          }
          this.owner = snapshot.isOwner
          this.applyStatus(snapshot.status)
          if (!this.owner) return
        }
      } else if (
        action === 'automatic-check' &&
        Date.now() - this.lastAutomaticCheckAt < this.automaticCheckCooldownMs
      )
        return
      await this.performUpdateAction(action === 'automatic-check' ? 'check' : action)
    } catch (error) {
      this.reportFailure(error, 'update-' + action)
    }
  }

  checkAutomatically(): void {
    if (!this.host.ready() || this.disposed || !this.host.active() || this.automaticCheck) return
    this.automaticCheck = this.request('automatic-check').finally(() => {
      this.automaticCheck = undefined
    })
  }

  async check(): Promise<void> {
    await this.request('check')
  }

  async download(): Promise<void> {
    await this.request('download')
  }

  async install(): Promise<void> {
    await this.request('install')
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.eventUnlisteners.forEach((unlisten) => unlisten())
    this.eventUnlisteners = []
    if (native && this.coordinatorReady) void updateApi.releaseOwner().catch(() => {})
    this.owner = false
    this.coordinatorReady = false
    this.abortWindowPreparations()
    if (this.pendingInstall?.timer) clearTimeout(this.pendingInstall.timer)
    this.pendingInstall?.settle?.(new Error('Application window closed during update preparation'))
    this.pendingInstall = undefined
    this.setInstallPreparing(false)
    this.updater?.dispose()
  }
}
