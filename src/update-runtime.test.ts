import { afterEach, expect, it, vi } from 'vitest'
import type { UpdateRuntimeHost } from './update-runtime'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

function makeHost(controller: AbortController): UpdateRuntimeHost {
  return {
    signal: controller.signal,
    ready: () => true,
    active: () => !controller.signal.aborted,
    checkOnLaunch: () => false,
    downloadAutomatically: () => false,
    inSettings: () => false,
    canPrepareInstall: () => true,
    pendingSave: async () => {},
    waitForRepositoryIdle: async () => {},
    flushPreferences: async () => {},
    saveFailed: () => false,
    setInstallPreparing: () => {},
    isExpectedPreparationBlock: () => false,
    statusChanged: () => {},
    reportFailure: vi.fn(),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

it('releases partial subscriptions and retries updater setup exactly once per window', async () => {
  const stops: ReturnType<typeof vi.fn>[] = []
  let fail = true
  const claimOwner = vi.fn(async () => ({ isOwner: true, status: { state: 'idle' } }))
  const releaseOwner = vi.fn(async () => {})
  vi.doMock('./lib/api', () => ({ native: true }))
  vi.doMock('./lib/update-api', () => ({ updateApi: { claimOwner, releaseOwner } }))
  vi.doMock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'owner' }) }))
  vi.doMock('@tauri-apps/api/event', () => ({
    listen: async (name: string) => {
      if (fail && name === 'shell-update-action') {
        fail = false
        throw new Error('registration unavailable')
      }
      const stop = vi.fn()
      stops.push(stop)
      return stop
    },
  }))
  const { UpdateRuntime } = await import('./update-runtime')
  const controller = new AbortController()
  const runtime = new UpdateRuntime(makeHost(controller))
  try {
    await expect(runtime.start()).rejects.toThrow('registration unavailable')
    expect(stops).toHaveLength(1)
    expect(stops[0]).toHaveBeenCalledOnce()
    expect(claimOwner).not.toHaveBeenCalled()
    await Promise.all([runtime.start(), runtime.start()])
    expect(claimOwner).toHaveBeenCalledOnce()
    expect(stops).toHaveLength(6)
    for (const stop of stops.slice(1)) expect(stop).not.toHaveBeenCalled()
  } finally {
    runtime.dispose()
    controller.abort()
  }
  for (const stop of stops) expect(stop).toHaveBeenCalledOnce()
  expect(releaseOwner).toHaveBeenCalledOnce()
})

it.each(['publish', 'begin'] as const)(
  'releases install preparation when the owner closes during %s without retaining a timer',
  async (stage) => {
    vi.resetModules()
    const pendingPublish = deferred<void>()
    const pendingBegin = deferred<string[]>()
    const installed = vi.fn()
    const publish = vi.fn(() => pendingPublish.promise)
    const beginInstall = vi.fn(() => pendingBegin.promise)
    const failInstall = vi.fn(async () => {})
    const confirmInstall = vi.fn(async () => {})
    const releaseOwner = vi.fn(async () => {})
    vi.doMock('./lib/api', () => ({ native: true }))
    vi.doMock('./lib/update-api', () => ({
      updateApi: {
        claimOwner: async () => ({ isOwner: true, status: { state: 'downloaded' } }),
        routeAction: async () => 'execute',
        publish,
        beginInstall,
        failInstall,
        confirmInstall,
        releaseOwner,
      },
    }))
    vi.doMock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
    vi.doMock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'owner' }) }))
    vi.doMock('./shell-updates', () => ({
      ShellUpdates: class {
        constructor(
          private host: {
            prepareInstall: () => Promise<string | undefined>
            changed: (...args: string[]) => void
          },
        ) {
          if (stage === 'publish') host.changed('downloaded', '', '', '', '')
        }
        async install() {
          await this.host.prepareInstall()
          installed()
        }
        dispose() {}
      },
    }))
    const { UpdateRuntime } = await import('./update-runtime')
    const controller = new AbortController()
    const host = makeHost(controller)
    const runtime = new UpdateRuntime(host)
    try {
      await runtime.start()
      const installation = runtime.install()
      await vi.waitFor(() =>
        expect(stage === 'begin' ? beginInstall : publish).toHaveBeenCalledOnce(),
      )
      runtime.dispose()
      controller.abort()
      const timers = vi.spyOn(globalThis, 'setTimeout')
      pendingPublish.resolve()
      pendingBegin.resolve(['owner', 'peer'])
      await installation
      expect(timers.mock.calls.some(([, delay]) => delay === 60_000)).toBe(false)
      expect(installed).not.toHaveBeenCalled()
      expect(confirmInstall).not.toHaveBeenCalled()
      if (stage === 'publish') expect(beginInstall).not.toHaveBeenCalled()
      else expect(failInstall).toHaveBeenCalledOnce()
      expect(releaseOwner).toHaveBeenCalledOnce()
    } finally {
      runtime.dispose()
    }
  },
)
