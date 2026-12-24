import { native } from './api'
import { listen } from '@tauri-apps/api/event'
/** Native Hide/minimize can leave document.visibilityState unchanged in a platform WebView. */
export function onApplicationVisibility(callback: (visible: boolean) => void): Promise<() => void> {
  if (!native) return Promise.resolve(() => {})
  return listen<boolean>('app:visibility', ({ payload }) => callback(payload))
}

export function isWindowForeground() {
  return document.visibilityState === 'visible' && document.hasFocus()
}

/** Automatic work is allowed only while the native window and WebView are active. */
export function observeWindowForeground(callback: (active: boolean) => void): () => void {
  let nativeVisible = true
  let focused = document.hasFocus()
  let previous: boolean | undefined
  let disposed = false
  let stopNative: (() => void) | undefined
  const publish = () => {
    if (disposed) return
    const active = nativeVisible && focused && document.visibilityState === 'visible'
    if (active !== previous) {
      previous = active
      callback(active)
    }
  }
  const focus = () => {
    focused = true
    publish()
  }
  const blur = () => {
    focused = false
    publish()
  }
  window.addEventListener('focus', focus)
  window.addEventListener('blur', blur)
  document.addEventListener('visibilitychange', publish)
  void onApplicationVisibility((visible) => {
    nativeVisible = visible
    publish()
  })
    .then((stop) => {
      if (disposed) stop()
      else stopNative = stop
    })
    .catch(() => {})
  publish()
  return () => {
    disposed = true
    window.removeEventListener('focus', focus)
    window.removeEventListener('blur', blur)
    document.removeEventListener('visibilitychange', publish)
    stopNative?.()
  }
}
