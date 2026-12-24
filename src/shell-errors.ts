/**
 * Catches errors that escape React or the module graph and shows them as a
 * dialog instead of leaving the window blank. The dialog is plain DOM so it
 * still works when the view layer has already failed. Every captured failure is
 * also appended to a local, app-owned error log the user can reveal from About.
 */
import { ensureErrorLog, recordErrorLog } from './lib/error-log-api'
import { native } from './lib/api'
import { translate, type Key } from './i18n'
import type { Locale } from './shared/locale'
import { formatTimestamp } from './shared/date-format'

type FailureKind = 'window' | 'promise' | 'graph' | 'render' | 'error'

type Failure = {
  message: string
  detail: string
  kind: FailureKind
  source: string
  when: number
}

const MAX_DETAIL = 12000
let installed = false
let overlay: HTMLElement | undefined
let failureCount = 0
let activeFailure: Failure | undefined
let copyReset: ReturnType<typeof setTimeout> | undefined

const locale = (): Locale => (document.documentElement.lang || 'en') as Locale
const t = (key: Key, params?: Record<string, string>) => translate(locale(), key, params)
const failureKindLabels: Record<FailureKind, Key> = {
  window: '窗口错误来源',
  promise: '异步错误来源',
  graph: '提交图错误来源',
  render: '界面错误来源',
  error: '运行时错误来源',
}

const describe = (error: unknown): Failure => {
  const when = Date.now()
  if (error instanceof Error) {
    const detail = [error.stack ?? '', error.cause ? `cause: ${String(error.cause)}` : '']
      .filter(Boolean)
      .join('\n')
    return {
      message: error.message || error.name,
      detail: detail.slice(0, MAX_DETAIL),
      kind: 'error',
      source: '',
      when,
    }
  }
  if (typeof error === 'string')
    return { message: error, detail: '', kind: 'error', source: '', when }
  try {
    const json = JSON.stringify(error, null, 2) ?? String(error)
    return {
      message: json.replace(/\s+/g, ' ').slice(0, 240),
      detail: json.slice(0, MAX_DETAIL),
      kind: 'error',
      source: '',
      when,
    }
  } catch {
    return { message: t('未知错误'), detail: '', kind: 'error', source: '', when }
  }
}

/** Send reports only from development builds and only to an explicitly configured endpoint. */
const sendReport = (failure: Failure) => {
  if (!import.meta.env.DEV) return
  const configuredEndpoint = import.meta.env.VITE_ERROR_BEACON?.trim()
  if (!configuredEndpoint) return

  let endpoint: URL
  try {
    endpoint = new URL(configuredEndpoint)
  } catch {
    return
  }
  if (endpoint.protocol !== 'https:' && endpoint.protocol !== 'http:') return

  void fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...failure, href: location.href, agent: navigator.userAgent }),
  }).catch(() => {})
}

/** Persist one failure to the local log. Logging must never throw back into the error path. */
const persistLog = (failure: Failure) => {
  if (!native) return
  recordErrorLog({
    time: new Date(failure.when).toISOString(),
    kind: failure.kind,
    reason: failure.message,
    content: [failure.source, failure.detail].filter(Boolean).join('\n'),
  })
}

const dialogText = (failure: Failure) =>
  [
    `${failure.message}`,
    `${t(failureKindLabels[failure.kind])}`,
    failure.source ? `${t('错误来源')}: ${failure.source}` : '',
    failure.detail,
    `${t('错误时间')}: ${new Date(failure.when).toISOString()}`,
  ]
    .filter(Boolean)
    .join('\n\n')

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      area.remove()
    }
  }
}

const closeOverlay = () => {
  if (copyReset) clearTimeout(copyReset)
  copyReset = undefined
  overlay?.remove()
  overlay = undefined
  activeFailure = undefined
}

const updateFailureDialog = (host: HTMLElement, failure: Failure) => {
  host.querySelector<HTMLElement>('[data-failure-title]')!.textContent = t('错误弹窗标题')
  host.querySelector<HTMLElement>('[data-failure-message]')!.textContent = failure.message
  host.querySelector<HTMLElement>('[data-failure-detail]')!.textContent =
    failure.detail || t('无可用调用栈')
  host.querySelector<HTMLElement>('[data-failure-status]')!.textContent = t('错误标记')
  const kind = host.querySelector<HTMLElement>('[data-failure-kind]')!
  kind.textContent = t(failureKindLabels[failure.kind])
  kind.dataset.kind = failure.kind
  const sourceBadge = host.querySelector<HTMLElement>('[data-failure-source-badge]')!
  const source = host.querySelector<HTMLElement>('[data-failure-source]')!
  sourceBadge.hidden = !failure.source
  sourceBadge.querySelector<HTMLElement>('[data-failure-source-label]')!.textContent = t('错误来源')
  source.textContent = failure.source
  if (failure.source) source.setAttribute('data-tip', failure.source)
  else source.removeAttribute('data-tip')
  const count = host.querySelector<HTMLElement>('[data-failure-count]')!
  count.hidden = failureCount < 2
  count.textContent = failureCount > 1 ? t('错误重复次数', { count: String(failureCount) }) : ''
  const time = host.querySelector<HTMLTimeElement>('[data-failure-time]')!
  const date = new Date(failure.when)
  time.dateTime = date.toISOString()
  time.textContent = formatTimestamp(failure.when, locale())
  time.setAttribute(
    'data-tip',
    date.toLocaleString(locale(), { dateStyle: 'full', timeStyle: 'medium' }),
  )
  time.setAttribute('aria-label', `${t('错误时间')}: ${time.textContent}`)
  host.querySelector<HTMLElement>('[data-failure-hint]')!.textContent = t('错误详情提示')
  host.querySelector<HTMLButtonElement>('[data-failure-close]')!.textContent = t('关闭')
  const headerClose = host.querySelector<HTMLButtonElement>('[data-failure-header-close]')!
  headerClose.setAttribute('aria-label', t('关闭'))
  headerClose.setAttribute('data-tip', t('关闭'))
  host.querySelector<HTMLButtonElement>('[data-failure-reload]')!.textContent = t('重新加载')
  host.querySelector<HTMLButtonElement>('[data-failure-copy]')!.textContent = t('复制详情')
}

const showFailure = (failure: Failure) => {
  failureCount += 1
  activeFailure = failure
  sendReport(failure)
  persistLog(failure)
  if (overlay) {
    updateFailureDialog(overlay, failure)
    return
  }
  const host = document.createElement('div')
  host.className = 'failure-overlay'
  host.dataset.failureOverlay = ''
  host.innerHTML = `
    <section class="failure-dialog" role="alertdialog" aria-modal="true" aria-labelledby="failure-title">
      <header class="failure-header">
        <h2 id="failure-title" data-failure-title></h2>
        <time class="failure-time" data-failure-time></time>
        <button class="failure-close" type="button" data-failure-header-close aria-label=""></button>
      </header>
      <div class="failure-meta">
        <span class="failure-badge failure-status"><span class="failure-status-dot" aria-hidden="true"></span><span data-failure-status></span></span>
        <span class="failure-badge failure-kind" data-failure-kind></span>
        <span class="failure-badge failure-source-badge" data-failure-source-badge hidden><span class="failure-badge-label" data-failure-source-label></span><span class="failure-source-value" data-failure-source></span></span>
        <span class="failure-badge failure-count" data-failure-count hidden></span>
      </div>
      <p class="failure-message" data-failure-message></p>
      <pre class="failure-detail selectable" data-failure-detail tabindex="0"></pre>
      <footer>
        <span class="failure-hint" data-failure-hint></span>
        <button class="button secondary" data-failure-close></button>
        <button class="button secondary" data-failure-reload></button>
        <button class="button primary" data-failure-copy></button>
      </footer>
    </section>`
  document.body.append(host)
  overlay = host
  updateFailureDialog(host, failure)
  const copy = host.querySelector<HTMLButtonElement>('[data-failure-copy]')!
  copy.addEventListener('click', () => {
    if (!activeFailure) return
    void copyText(dialogText(activeFailure)).then((ok) => {
      if (!copy.isConnected) return
      copy.textContent = t(ok ? '复制成功' : '复制失败')
      if (copyReset) clearTimeout(copyReset)
      copyReset = setTimeout(() => {
        if (copy.isConnected) copy.textContent = t('复制详情')
        copyReset = undefined
      }, 1500)
    })
  })
  host
    .querySelector<HTMLButtonElement>('[data-failure-close]')!
    .addEventListener('click', closeOverlay)
  host
    .querySelector<HTMLButtonElement>('[data-failure-header-close]')!
    .addEventListener('click', closeOverlay)
  host
    .querySelector<HTMLButtonElement>('[data-failure-reload]')!
    .addEventListener('click', () => location.reload())
  copy.focus()
}

/** Report a failure that a caller caught itself, such as a React boundary. */
export function reportFailure(error: unknown, source: FailureKind = 'render') {
  const failure = { ...describe(error), kind: source, source: '' }
  if (installed) showFailure(failure)
  else {
    persistLog(failure)
    console.error(error)
  }
}

export function installErrorReporting() {
  if (installed) return
  installed = true
  // Create the log eagerly so About always has a real file to reveal, even with zero errors.
  if (native) {
    try {
      void ensureErrorLog().catch(() => {})
    } catch {
      // Installing error reporting must survive a broken logging bridge.
    }
  }
  window.addEventListener('error', (event) => {
    // The browser retries undelivered observations on the next frame. Actual exceptions
    // carrying the same text still follow the normal failure path.
    if (
      event.error == null &&
      event.lineno === 0 &&
      event.colno === 0 &&
      (event.message === 'ResizeObserver loop completed with undelivered notifications.' ||
        event.message === 'ResizeObserver loop limit exceeded')
    )
      return
    const failure = describe(event.error ?? event.message)
    showFailure({
      ...failure,
      kind: 'window',
      source: event.filename ? `${event.filename}:${event.lineno}` : '',
    })
  })
  window.addEventListener('unhandledrejection', (event) => {
    showFailure({ ...describe(event.reason), kind: 'promise', source: '' })
  })
}
