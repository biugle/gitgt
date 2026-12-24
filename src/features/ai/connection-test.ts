import { icon } from '../../lib/icons'
import type { Key } from '../../i18n'
import { aiApi, errorMessage } from './api'
import type { AiRoute } from './preferences'
import type { AiRequest } from './api'

type TestStatus = 'pending' | 'success' | 'error'
const results = new Map<string, { status: TestStatus; detail?: string }>()
let running: string | null = null
let generation = 0

export function setAiResult(output: HTMLElement | null, status: TestStatus, text: string) {
  if (!output) return
  output.dataset.status = status
  output.textContent = text
  output.dataset.tip = text
}

function renderTests() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-ai-test-key]')) {
    const key = button.dataset.aiTestKey!
    const result = results.get(key)
    const pending = running === key
    button.disabled = Boolean(running) || button.dataset.aiTestAllowed !== 'true'
    if (pending) button.setAttribute('aria-busy', 'true')
    else button.removeAttribute('aria-busy')
    button.querySelector('.ai-test-spinner')?.remove()
    if (pending) {
      const spinner = document.createElement('span')
      spinner.className = 'ai-test-spinner'
      spinner.innerHTML = icon('refresh', 12)
      button.append(spinner)
    }
    const output =
      button.closest('[data-ai-test-row]')?.querySelector<HTMLElement>('[data-ai-test-result]') ??
      null
    if (result) {
      setAiResult(
        output,
        result.status,
        result.status === 'pending'
          ? (button.dataset.aiTestWaiting ?? '')
          : result.status === 'success'
            ? (button.dataset.aiTestSuccess ?? '')
            : (result.detail ?? ''),
      )
    } else if (output) {
      output.textContent = ''
      delete output.dataset.status
      delete output.dataset.tip
    }
  }
}

export function prepareConnectionTest(
  button: HTMLButtonElement,
  route: AiRoute,
  allowed: boolean,
  t: (key: Key) => string,
  scope: 'default' | 'provider',
) {
  button.dataset.aiTestKey = JSON.stringify([
    scope,
    route.agent,
    route.provider,
    route.model,
    route.effort,
  ])
  button.dataset.aiTestAllowed = String(allowed)
  button.dataset.aiTestWaiting = t('等待 AI 回复')
  button.dataset.aiTestSuccess = t('连接成功')
  renderTests()
}

export function invalidateConnectionTests() {
  generation++
  for (const key of results.keys()) if (key !== running) results.delete(key)
  renderTests()
}

export async function runConnectionTest(
  button: HTMLButtonElement,
  route: AiRoute,
  afterSuccess?: () => Promise<void>,
  providerConfig?: AiRequest['providerConfig'],
) {
  const key = button.dataset.aiTestKey
  if (!key || running || button.disabled) return
  running = key
  const started = generation
  results.set(key, { status: 'pending' })
  renderTests()
  try {
    const request: AiRequest = {
      id: crypto.randomUUID(),
      root: null,
      route,
      scope: { kind: 'chat' },
      prompt: 'Reply with OK.',
      label: 'Test',
      fingerprint: '',
      full: false,
      conversation: false,
      providerConfig,
    }
    try {
      await aiApi.run(request)
    } catch (error) {
      const detail = errorMessage(error).toLocaleLowerCase()
      if (!route.model || !detail.includes('model')) throw error
      await aiApi.run({ ...request, route: { ...route, model: '' } })
    }
    await afterSuccess?.()
    results.set(key, { status: 'success' })
  } catch (error) {
    results.set(key, { status: 'error', detail: errorMessage(error) })
  } finally {
    running = null
    if (started !== generation) results.delete(key)
    while (results.size > 32) results.delete(results.keys().next().value!)
    renderTests()
  }
}
