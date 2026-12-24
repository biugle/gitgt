import { expect, it, vi } from 'vitest'
import { aiApi } from './api'
import {
  invalidateConnectionTests,
  prepareConnectionTest,
  runConnectionTest,
} from './connection-test'
import { normalizeAi, type AiPreferences } from './preferences'
import { bindProviderSettings, renderProviderSettings } from './provider-settings'
import type { Key } from '../../i18n'

const t = (key: Key) => key
function field(root: HTMLElement, name: string) {
  return root.querySelector<HTMLInputElement>(`[data-provider-${name}]`)!
}
function button(root: HTMLElement, name: string) {
  return root.querySelector<HTMLButtonElement>(`[data-provider-${name}]`)!
}

it('creates a labelled provider draft locally and persists only valid completed fields', async () => {
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  const save = vi.fn(async (_next: Partial<AiPreferences>) => true)
  const secret = vi.spyOn(aiApi, 'secret').mockResolvedValue(undefined)
  const host = document.createElement('div')
  host.innerHTML = renderProviderSettings(t)
  document.body.append(host)
  try {
    bindProviderSettings(host, settings, save, t)(new Set(['codex']))
    button(host, 'add').click()
    expect(host.querySelector<HTMLElement>('[data-provider-form]')?.hidden).toBe(false)
    expect(save).not.toHaveBeenCalled()
    button(host, 'save').click()
    expect(host.querySelector<HTMLElement>('[data-provider-feedback]')?.dataset.status).toBe(
      'error',
    )
    field(host, 'name').value = 'Local'
    field(host, 'url').value = 'http://127.0.0.1:8000/v1'
    field(host, 'key').value = 'fixture-key'
    host.querySelector<HTMLInputElement>('[data-provider-model-list] input')!.value = 'demo'
    button(host, 'save').click()
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    const saved = save.mock.calls[0][0]
    expect(saved).toEqual({
      providers: [expect.objectContaining({ name: 'Local', agent: 'codex', models: ['demo'] })],
    })
    expect(JSON.stringify(saved)).not.toContain('fixture-key')
    expect(secret).toHaveBeenCalledWith(saved.providers![0].id, 'fixture-key')
  } finally {
    host.remove()
    vi.restoreAllMocks()
  }
})

it('tests a provider independently from the default route and displays success and failure state', async () => {
  invalidateConnectionTests()
  const settings = normalizeAi({
    enabled: true,
    agent: 'codex',
    providers: [
      {
        id: 'relay',
        agent: 'claude',
        name: 'Relay',
        baseUrl: 'https://example.invalid/v1',
        models: ['custom-model'],
      },
      {
        id: 'second',
        agent: 'codex',
        name: 'Other endpoint',
        baseUrl: 'https://other.invalid/v1',
        models: ['another-model'],
      },
    ],
  })
  const host = document.createElement('div')
  host.innerHTML =
    renderProviderSettings(t) +
    '<div data-ai-test-row><span data-ai-test-result role="status"></span><button data-default-test>Test</button></div>'
  document.body.append(host)
  let finish!: (value: { text: string; recovered: boolean }) => void
  const run = vi
    .spyOn(aiApi, 'run')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    .mockRejectedValueOnce(new Error('Authentication failed'))
    .mockResolvedValueOnce({ text: 'OK', recovered: false })
  try {
    bindProviderSettings(
      host,
      settings,
      vi.fn(async () => true),
      t,
    )(new Set(['codex', 'claude']))
    const icons = Array.from(host.querySelectorAll('[data-provider-tabs] button svg'))
    expect(icons).toHaveLength(2)
    expect(icons[0].outerHTML).toBe(icons[1].outerHTML)
    expect(host.querySelector('[data-provider-tabs] img')).toBeNull()
    const providerTest = button(host, 'test')
    const defaultTest = host.querySelector<HTMLButtonElement>('[data-default-test]')!
    const defaultRoute = { agent: 'codex', provider: '', model: '', effort: '' }
    prepareConnectionTest(defaultTest, defaultRoute, true, t, 'default')
    providerTest.click()
    expect(run.mock.calls[0][0].route).toEqual({
      agent: 'claude',
      provider: 'relay',
      model: 'custom-model',
      effort: '',
    })
    expect(providerTest.disabled).toBe(true)
    expect(defaultTest.disabled).toBe(true)
    expect(providerTest.querySelector('.ai-test-spinner')).not.toBeNull()
    finish({ text: 'OK', recovered: false })
    const result = providerTest
      .closest('[data-ai-test-row]')!
      .querySelector<HTMLElement>('[data-ai-test-result]')!
    await vi.waitFor(() => expect(result.dataset.status).toBe('success'))
    expect(result.textContent).toBe('连接成功')
    providerTest.click()
    await vi.waitFor(() => expect(result.dataset.status).toBe('error'))
    expect(result.textContent).toBe('Authentication failed')
    await runConnectionTest(defaultTest, defaultRoute)
    expect(
      defaultTest.closest('[data-ai-test-row]')!.querySelector<HTMLElement>('[data-ai-test-result]')
        ?.dataset.status,
    ).toBe('success')
  } finally {
    host.remove()
    invalidateConnectionTests()
    vi.restoreAllMocks()
  }
})

it('tests an unsaved provider with only URL and key and leaves the model optional', async () => {
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  const host = document.createElement('div')
  host.innerHTML = renderProviderSettings(t)
  document.body.append(host)
  const run = vi.spyOn(aiApi, 'run').mockResolvedValue({ text: 'OK', recovered: false })
  try {
    bindProviderSettings(
      host,
      settings,
      vi.fn(async () => true),
      t,
    )(new Set(['codex']))
    button(host, 'add').click()
    field(host, 'url').value = 'https://example.invalid/v1'
    field(host, 'url').dispatchEvent(new Event('input'))
    field(host, 'key').value = 'temporary-key'
    field(host, 'key').dispatchEvent(new Event('input'))
    const test = button(host, 'test')
    expect(test.disabled).toBe(false)
    test.click()
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    expect(run.mock.calls[0][0].route.model).toBe('')
    expect(run.mock.calls[0][0].providerConfig).toMatchObject({
      agent: 'codex',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'temporary-key',
    })
  } finally {
    host.remove()
    vi.restoreAllMocks()
  }
})

it('keeps every configured provider accessible with full names and stable keyboard focus', () => {
  const providers = Array.from({ length: 12 }, (_, index) => ({
    id: `provider-${index}`,
    agent: 'codex',
    name: `${index + 1} ${'Long provider name '.repeat(3)}`.trim(),
    baseUrl: `https://provider-${index}.example.invalid/v1`,
    models: [`model-${index}`],
  }))
  const settings = normalizeAi({
    enabled: true,
    agent: 'codex',
    provider: providers[11].id,
    model: providers[11].models[0],
    providers,
  })
  const host = document.createElement('div')
  host.innerHTML = renderProviderSettings(t)
  document.body.append(host)
  try {
    bindProviderSettings(host, settings, vi.fn(), t)(new Set(['codex']))
    const tabs = host.querySelector<HTMLElement>('[data-provider-tabs]')!
    const choices = Array.from(tabs.querySelectorAll<HTMLButtonElement>('button'))
    expect(choices.map((choice) => choice.dataset.tip)).toEqual(providers.map((p) => p.name))
    expect(choices[11].getAttribute('aria-pressed')).toBe('true')
    expect(button(host, 'add').disabled).toBe(true)
    expect(tabs.contains(button(host, 'add'))).toBe(false)
    for (const index of [0, 5, 11]) {
      const choice = choices[index]
      choice.focus()
      choice.click()
      expect(document.activeElement).toBe(choice)
      expect(tabs.querySelector('[aria-pressed="true"]')).toBe(choice)
      expect(field(host, 'name').value).toBe(providers[index].name)
      expect(field(host, 'url').value).toBe(providers[index].baseUrl)
    }
    field(host, 'name').value = 'Unsaved name'
    field(host, 'name').dispatchEvent(new Event('input'))
    expect(choices.every((choice) => choice.disabled)).toBe(true)
    button(host, 'cancel').click()
    expect(choices.every((choice) => !choice.disabled)).toBe(true)
    expect(tabs.querySelector('[aria-pressed="true"]')).toBe(choices[11])
  } finally {
    host.remove()
  }
})

it('normalizes semicolon-separated model IDs and preserves multiple compatible Agents', async () => {
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  const save = vi.fn(async (_next: Partial<AiPreferences>) => true)
  const secret = vi.spyOn(aiApi, 'secret').mockResolvedValue(undefined)
  const host = document.createElement('div')
  host.innerHTML = renderProviderSettings(t)
  document.body.append(host)
  try {
    bindProviderSettings(host, settings, save, t)(new Set(['codex', 'claude']))
    button(host, 'add').click()
    const compatible = host.querySelector<HTMLSelectElement>('[data-provider-agents]')!
    compatible.options[0].selected = true
    compatible.options[1].selected = true
    compatible.dispatchEvent(new Event('change'))
    field(host, 'name').value = 'Multi'
    field(host, 'url').value = 'http://127.0.0.1:8000/v1'
    host.querySelector<HTMLInputElement>('[data-provider-key]')!.value = 'key'
    host.querySelector<HTMLInputElement>('[data-provider-model-list] input')!.value = 'a; b; a'
    host
      .querySelector<HTMLInputElement>('[data-provider-model-list] input')!
      .dispatchEvent(new Event('input'))
    expect(button(host, 'save').disabled).toBe(false)
    button(host, 'save').click()
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    expect(save.mock.calls[0][0]).toEqual({
      providers: [
        expect.objectContaining({
          agent: 'codex',
          agents: ['codex', 'claude'],
          models: ['a', 'b'],
        }),
      ],
    })
  } finally {
    host.remove()
    secret.mockRestore()
  }
})
