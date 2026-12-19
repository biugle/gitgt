import { UpdateRuntime, type UpdateRuntimeHost } from './update-runtime'

type UpdateControllerState = {
  ready: boolean
  checkOnLaunch: boolean
  downloadAutomatically: boolean
  inSettings: boolean
  canPrepareInstall: boolean
  pendingSave: Promise<void>
  saveFailed: boolean
}

export type UpdateControllerHost = {
  signal: AbortSignal
  state: () => UpdateControllerState
  waitForRepositoryIdle: UpdateRuntimeHost['waitForRepositoryIdle']
  flushPreferences: UpdateRuntimeHost['flushPreferences']
  setInstallPreparing: UpdateRuntimeHost['setInstallPreparing']
  isExpectedPreparationBlock: UpdateRuntimeHost['isExpectedPreparationBlock']
  statusChanged: UpdateRuntimeHost['statusChanged']
  reportFailure: UpdateRuntimeHost['reportFailure']
}

export class UpdateController {
  private readonly runtime: UpdateRuntime

  constructor(private readonly host: UpdateControllerHost) {
    this.runtime = new UpdateRuntime(this.createRuntimeHost())
  }

  private createRuntimeHost(): UpdateRuntimeHost {
    const state = () => this.host.state()
    return {
      signal: this.host.signal,
      ready: () => state().ready,
      active: () => !this.host.signal.aborted,
      checkOnLaunch: () => state().checkOnLaunch,
      downloadAutomatically: () => state().downloadAutomatically,
      inSettings: () => state().inSettings,
      canPrepareInstall: () => state().canPrepareInstall,
      pendingSave: () => state().pendingSave,
      waitForRepositoryIdle: this.host.waitForRepositoryIdle,
      flushPreferences: this.host.flushPreferences,
      saveFailed: () => state().saveFailed,
      setInstallPreparing: this.host.setInstallPreparing,
      isExpectedPreparationBlock: this.host.isExpectedPreparationBlock,
      statusChanged: this.host.statusChanged,
      reportFailure: this.host.reportFailure,
    }
  }

  get isOwner(): boolean {
    return this.runtime.isOwner
  }

  start(): Promise<void> {
    return this.runtime.start()
  }

  action(action: 'check' | 'download' | 'install'): Promise<void> {
    return this.runtime[action]()
  }

  checkAutomatically(): void {
    this.runtime.checkAutomatically()
  }

  showProgress(root: HTMLElement, label: string): void {
    this.runtime.showProgress(root, label)
  }

  notes(locale: string): string {
    return this.runtime.notes(locale)
  }

  dispose(): void {
    this.runtime.dispose()
  }
}
