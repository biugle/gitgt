import { native } from './api'
import { currentWindowTarget, listen } from './window-events'
/** Native Hide/minimize can leave document.visibilityState unchanged in a platform WebView. */
export async function onApplicationVisibility(
  callback: (visible: boolean) => void,
): Promise<() => void> {
  if (!native) return () => {}
  return listen<boolean>(
    'app:visibility',
    ({ payload }) => callback(payload),
    await currentWindowTarget(),
  )
}

/** One-shot check when a suspended repository receives input before WebView visibility catches up. */
export async function nativeWindowIsActive(): Promise<boolean> {
  if (!native) return false
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const current = getCurrentWindow()
    const [visible, minimized, focused] = await Promise.all([
      current.isVisible(),
      current.isMinimized(),
      current.isFocused(),
    ])
    return visible && !minimized && focused
  } catch {
    return false
  }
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
