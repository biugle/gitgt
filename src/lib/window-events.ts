import {
  listen as subscribe,
  type EventCallback,
  type Options,
  type UnlistenFn,
} from '@tauri-apps/api/event'

export type { EventCallback, UnlistenFn } from '@tauri-apps/api/event'

// An unscoped listener also receives commands addressed to a different window.
// Application-wide broadcasts still reach every labeled listener.
export async function currentWindowTarget() {
  return { target: (await import('@tauri-apps/api/window')).getCurrentWindow().label }
}

// Tauri types unlisten as void, but the native IPC can still reject after the window exits.
async function release(stop: UnlistenFn) {
  try {
    await stop()
  } catch {
    // The WebView no longer has a native subscription to remove.
  }
}

export async function listen<T>(name: string, handler: EventCallback<T>, options?: Options) {
  let active = true
  const stop = await subscribe<T>(
    name,
    (event) => {
      if (active) return handler(event)
    },
    options,
  )
  return () => {
    if (!active) return
    active = false
    void release(stop)
  }
}

/** A pending Tauri subscription may resolve after its window has gone away. */
export function releaseOnAbort(signal: AbortSignal, stop: UnlistenFn) {
  if (signal.aborted) void release(stop)
  else signal.addEventListener('abort', () => void release(stop), { once: true })
}

export function windowEvents(signal: AbortSignal, options?: Options) {
  return async <T>(name: string, handler: EventCallback<T>) => {
    if (signal.aborted) return
    const stop = await subscribe<T>(
      name,
      (event) => {
        if (!signal.aborted) return handler(event)
      },
      options,
    )
    releaseOnAbort(signal, stop)
  }
}
