import { native } from './lib/api'
import { icon, type Icon } from './lib/icons'
import { translate } from './i18n'
import type { Locale } from './lib/settings'
const installed = new WeakSet<HTMLElement>()
export async function windowAction(action: Icon, flush: () => Promise<void>, rejected: () => void) {
  if (!native) {
    if (action === 'fullscreen') {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        rejected()
      }
    }
    return
  }
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const desktopWindow = getCurrentWindow()
  if (action === 'minimize') await desktopWindow.minimize()
  if (action === 'maximize') await desktopWindow.toggleMaximize()
  if (action === 'close') {
    await flush()
    await desktopWindow.close()
  }
  if (action === 'fullscreen')
    await desktopWindow.setFullscreen(!(await desktopWindow.isFullscreen()))
}
/** Windows alone has the requested F11 exception. No idle polling or repeated registrations. */
export async function installWindowsChrome(
  signal: AbortSignal,
  root: HTMLElement,
  action: (value: Icon) => void,
) {
  if (signal.aborted || installed.has(root)) return
  installed.add(root)
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  if (signal.aborted) {
    installed.delete(root)
    return
  }
  const desktopWindow = getCurrentWindow()
  let maximized = false,
    fullscreen = false
  let clickTimer: ReturnType<typeof setTimeout> | undefined
  let resizeTimer: ReturnType<typeof setTimeout> | undefined
  let reading = false,
    dirty = false
  const paint = () => {
    document.documentElement.dataset.windowMaximized = String(maximized || fullscreen)
    const button = root.querySelector<HTMLButtonElement>('[data-window="maximize"]')
    if (!button) return
    const label = translate(
      document.documentElement.lang as Locale,
      maximized || fullscreen ? '还原' : '最大化',
    )
    button.innerHTML = icon(maximized || fullscreen ? 'restore' : 'maximize', 14)
    button.title = label
    button.setAttribute('aria-label', label)
  }
  const read = async () => {
    if (signal.aborted) return
    if (reading) {
      dirty = true
      return
    }
    reading = true
    try {
      ;[maximized, fullscreen] = await Promise.all([
        desktopWindow.isMaximized(),
        desktopWindow.isFullscreen(),
      ])
      if (!signal.aborted) paint()
    } catch {
      // A closing window can refuse a late chrome-state read.
    } finally {
      reading = false
      if (dirty && !signal.aborted) {
        dirty = false
        void read()
      }
    }
  }
  const stop = await desktopWindow.onResized(() => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => void read(), 60)
  })
  if (signal.aborted) {
    stop()
    installed.delete(root)
    return
  }
  root.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-window="maximize"]'))
        return
      clearTimeout(clickTimer)
      if (event.detail > 1) return
      if (!event.detail) action(fullscreen ? 'fullscreen' : 'maximize')
      else clickTimer = setTimeout(() => action(fullscreen ? 'fullscreen' : 'maximize'), 350)
    },
    { signal },
  )
  root.addEventListener(
    'dblclick',
    (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-window="maximize"]'))
        return
      clearTimeout(clickTimer)
      action('fullscreen')
    },
    { signal },
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'F11' || event.repeat) return
      event.preventDefault()
      action('fullscreen')
    },
    { signal },
  )
  window.addEventListener('gitgt:rendered', paint, { signal })
  signal.addEventListener(
    'abort',
    () => {
      stop()
      installed.delete(root)
      clearTimeout(clickTimer)
      clearTimeout(resizeTimer)
    },
    { once: true },
  )
  await read()
}
