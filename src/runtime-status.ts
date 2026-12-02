import { api, native } from './lib/api'
import { icon } from './lib/icons'
import './runtime-status.css'
import { translate } from './i18n'
import type { Locale } from './lib/settings'
export function installRuntimeStatus(signal: AbortSignal, root: HTMLElement) {
  let memory: number | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    toast: HTMLDivElement | undefined,
    reading = false,
    lastRead = -Infinity
  const foreground = () => document.visibilityState === 'visible' && document.hasFocus()
  root.dataset.runtimeVisible = String(foreground())
  const display = () => {
    const value = root.querySelector<HTMLElement>('[data-memory]')
    if (value && memory !== undefined) {
      value.textContent = `${(memory / 1048576).toFixed(1)} MB`
      value.title = translate(document.documentElement.lang as Locale, '原生进程内存')
    }
  }
  const stop = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const schedule = () => {
    stop()
    if (native && !signal.aborted && foreground()) timer = setTimeout(read, 30000)
  }
  const read = async () => {
    stop()
    if (signal.aborted || !foreground() || reading) return
    if (native) {
      reading = true
      lastRead = Date.now()
      try {
        memory = await api.memoryUsage()
        lastRead = Date.now()
        if (!signal.aborted && foreground()) display()
      } catch {
        /* Optional measurement has no fabricated fallback. */
      } finally {
        reading = false
      }
    }
    schedule()
  }
  const wake = () => {
    root.dataset.runtimeVisible = String(foreground())
    if (!foreground()) {
      stop()
      return
    }
    if (!reading && Date.now() - lastRead >= 30000) void read()
    else if (!reading && !timer) schedule()
  }
  const operation = (event: Event) => {
    const text = (event as CustomEvent<string>).detail
    toast?.remove()
    toast = undefined
    if (!text || signal.aborted) return
    toast = document.createElement('div')
    toast.className = 'operation-toast'
    toast.setAttribute('role', 'status')
    toast.innerHTML = icon('refresh', 18)
    const label = document.createElement('span')
    label.textContent = text
    toast.append(label)
    document.body.append(toast)
  }
  window.addEventListener('gitgt:operation', operation, { signal })
  window.addEventListener('gitgt:rendered', display, { signal })
  document.addEventListener('visibilitychange', wake, { signal })
  window.addEventListener('focus', wake, { signal })
  window.addEventListener('blur', wake, { signal })
  root.addEventListener('pointerdown', wake, { signal, passive: true })
  root.addEventListener('keydown', wake, { signal })
  signal.addEventListener(
    'abort',
    () => {
      stop()
      delete root.dataset.runtimeVisible
      toast?.remove()
    },
    { once: true },
  )
  document.addEventListener(
    'contextmenu',
    (event) => {
      if (!(
        event.target instanceof Element &&
        event.target.closest('input,textarea,[contenteditable="true"]')
      ))
        event.preventDefault()
    },
    { signal },
  )
  void read()
}
