import { api, native } from './lib/api'
import { onApplicationVisibility } from './lib/application-visibility'
import './runtime-status.css'
import { translate } from './i18n'
import type { Locale } from './lib/settings'
import {
  clearNotice,
  clearWindowNotices,
  currentNotice,
  currentNoticeAction,
  noticeDurationMs,
  type Notice,
} from './shared/notice'
export function installRuntimeStatus(signal: AbortSignal, root: HTMLElement) {
  let memory: number | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    reading = false,
    lastRead = -Infinity,
    notice: Notice | null = currentNotice(),
    noticeTimer: ReturnType<typeof setTimeout> | undefined,
    operationText = ''
  const title = () => {
    const label = root.querySelector<HTMLElement>('.operation-title')
    if (!label) return
    const message = notice?.message ?? operationText
    const loading = Boolean(message && (notice ? notice.kind === 'loading' : operationText))
    const action = currentNoticeAction()
    if (loading || action) {
      const content = document.createElement('span')
      content.className = loading ? 'operation-loading-text' : 'operation-message'
      content.textContent = message
      label.replaceChildren(content)
      if (action) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'operation-cancel'
        button.textContent = action.label
        button.title = action.label
        button.disabled = !!action.disabled
        button.onclick = () => {
          if (!signal.aborted && !button.disabled && currentNoticeAction() === action) action.run()
        }
        label.append(button)
      }
    } else label.textContent = message
    root.toggleAttribute('data-operation-loading', Boolean(operationText || loading || action))
    label.title = message
    label.dataset.noticeKind = notice?.kind ?? (operationText ? 'loading' : 'default')
    label.setAttribute('role', notice?.kind === 'error' ? 'alert' : 'status')
  }
  const noticeChanged = () => {
    const previous = notice
    notice = currentNotice()
    title()
    if (noticeTimer && notice === previous) return
    clearTimeout(noticeTimer)
    noticeTimer = undefined
    if (notice && notice.kind !== 'loading') {
      const id = notice.id
      noticeTimer = setTimeout(() => clearNotice(id), noticeDurationMs)
    }
  }
  let nativeVisible = true
  const foreground = () =>
    nativeVisible && document.visibilityState === 'visible' && document.hasFocus()
  root.dataset.runtimeVisible = String(foreground())
  const memoryTarget = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>('[data-memory]') : null
  const display = () => {
    const value = root.querySelector<HTMLElement>('[data-memory]')
    if (!value) return
    if (!native) {
      value.removeAttribute('role')
      value.removeAttribute('tabindex')
      value.removeAttribute('aria-label')
      value.removeAttribute('aria-description')
      value.title = ''
      value.textContent = ''
      return
    }
    const locale = document.documentElement.lang as Locale
    const description = translate(locale, '原生进程内存')
    const refreshLabel = translate(locale, '双击刷新内存')
    value.setAttribute('role', 'button')
    value.setAttribute('tabindex', '0')
    value.setAttribute('aria-label', refreshLabel)
    value.setAttribute('aria-description', description)
    value.title = `${description} · ${refreshLabel}`
    if (memory !== undefined) value.textContent = `${(memory / 1048576).toFixed(1)} MB`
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
  const refreshMemory = (event: Event) => {
    if (memoryTarget(event.target)) void read()
  }
  const memoryKeydown = (event: KeyboardEvent) => {
    if (!memoryTarget(event.target) || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    void read()
  }
  const operation = (event: Event) => {
    operationText = (event as CustomEvent<string>).detail
    title()
  }
  void onApplicationVisibility((visible) => {
    if (signal.aborted) return
    nativeVisible = visible
    wake()
  })
    .then((stopVisibility) => {
      if (signal.aborted) stopVisibility()
      else signal.addEventListener('abort', stopVisibility, { once: true })
    })
    .catch(() => {})
  window.addEventListener('gitgt:operation', operation, { signal })
  window.addEventListener('gitgt:notice', noticeChanged, { signal })
  window.addEventListener('gitgt:rendered', title, { signal })
  window.addEventListener('gitgt:rendered', display, { signal })
  document.addEventListener('visibilitychange', wake, { signal })
  window.addEventListener('focus', wake, { signal })
  window.addEventListener('blur', wake, { signal })
  root.addEventListener('pointerdown', wake, { signal, passive: true })
  root.addEventListener('keydown', wake, { signal })
  root.addEventListener('dblclick', refreshMemory, { signal })
  root.addEventListener('keydown', memoryKeydown, { signal })
  signal.addEventListener(
    'abort',
    () => {
      stop()
      clearTimeout(noticeTimer)
      clearWindowNotices()
      root.querySelector('.operation-title')?.replaceChildren()
      delete root.dataset.runtimeVisible
      root.removeAttribute('data-operation-loading')
      const value = root.querySelector<HTMLElement>('[data-memory]')
      value?.removeAttribute('role')
      value?.removeAttribute('tabindex')
      value?.removeAttribute('aria-label')
      value?.removeAttribute('aria-description')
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
  display()
  void read()
  noticeChanged()
}
