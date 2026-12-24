import { expect, it, vi } from 'vitest'
vi.mock('../../lib/api', () => ({ native: true }))
import { loadShellCatalog, translate } from '../../i18n'
import { DEFAULT_PREFERENCES } from '../../lib/settings'
import { aiMask } from './icons'
import sparkles from './sparkles.svg?inline'
import { aiApi, errorMessage } from './api'
import { publishAgents } from './availability'
import { bindAiSettings, renderAiSettings } from './settings-view'

it('localizes each AI accent choice and its tooltip without changing the saved preset ID', async () => {
  for (const locale of ['zh-CN', 'en', 'fr', 'ru'] as const) {
    await loadShellCatalog(locale)
    const root = document.createElement('div')
    root.innerHTML = renderAiSettings({
      ...DEFAULT_PREFERENCES,
      locale,
      ai: { ...DEFAULT_PREFERENCES.ai, enabled: true },
    })
    for (const [id, key] of Object.entries({
      gold: '金粉',
      violet: '紫蓝',
      ocean: '海蓝',
      jade: '青玉',
      coral: '珊瑚橙',
    } as const)) {
      const choice = root.querySelector<HTMLButtonElement>(`[data-ai-color="${id}"]`)!
      const label = translate(locale, key)
      expect(choice.getAttribute('aria-label')).toBe(label)
      expect(choice.dataset.tip).toBe(label)
      expect(choice.dataset.aiColor).toBe(id)
    }
  }
})

it('places the independent MeiMei switch directly below AI and renders the label state', () => {
  const root = document.createElement('div')
  for (const enabled of [false, true]) {
    root.innerHTML = renderAiSettings({
      ...DEFAULT_PREFERENCES,
      locale: 'zh-CN',
      ai: { ...DEFAULT_PREFERENCES.ai, enabled },
    })
    const panel = root.querySelector<HTMLElement>('[data-ai-settings]')!
    expect(panel.querySelector('.ai-enabled-label')?.textContent).toBe('AI 功能')
    expect(panel.dataset.aiEnabled).toBe(String(enabled))
    expect(panel.dataset.aiTransition).toBe('')
    const switches = panel.querySelectorAll<HTMLButtonElement>('[role="switch"]')
    expect(switches[0].dataset.aiSwitch).toBe('enabled')
    expect(switches[1].getAttribute('aria-label')).toBe('小美')
    expect(switches[1].getAttribute('aria-checked')).toBe('true')
    const credit = switches[1].closest('.setting-row')?.querySelector('a')
    expect(credit?.textContent).toBe('Powered by AoraBot')
    expect(credit?.href).toBe('https://github.com/sam70361/aora-bot')
    expect(credit?.target).toBe('_blank')
  }
})

it('waits for native opt-in and restores the local list and expanded prompts before repaint', async () => {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    locale: 'zh-CN' as const,
    ai: { ...DEFAULT_PREFERENCES.ai, enabled: true },
  }
  const root = document.createElement('div')
  document.body.append(root)
  const detect = vi
    .spyOn(aiApi, 'detect')
    .mockResolvedValue([
      { id: 'codex', name: 'Codex', version: '1', installed: true, supported: true },
    ])
  let saved!: () => void
  const pending = new Promise<void>((resolve) => {
    saved = resolve
  })
  try {
    root.innerHTML = renderAiSettings(preferences)
    bindAiSettings(root, preferences, vi.fn(), pending)
    await Promise.resolve()
    expect(detect).not.toHaveBeenCalled()
    saved()
    await vi.waitFor(() =>
      expect(root.querySelector('[data-ai-agent] option[value="codex"]')).not.toBeNull(),
    )
    expect(detect).toHaveBeenCalledOnce()
    const prompts = root.querySelector<HTMLDetailsElement>('[data-ai-prompts]')!
    prompts.open = true
    prompts.dispatchEvent(new Event('toggle'))
    root.innerHTML = renderAiSettings(preferences)
    expect(root.querySelector('[data-ai-agent-list]')?.textContent).toContain('Codex')
    expect(root.querySelector('[data-ai-prompts][open]')).not.toBeNull()
  } finally {
    root.remove()
    publishAgents([])
    detect.mockRestore()
  }
})

it('shows actionable diagnostics in the application language', async () => {
  const old = document.documentElement.lang
  try {
    for (const locale of ['zh-CN', 'en', 'fr'] as const) {
      await loadShellCatalog(locale)
      document.documentElement.lang = locale
      expect(errorMessage({ code: 'ai.credentialsMissing', params: {} })).toBe(
        translate(locale, 'Agent 缺少凭据'),
      )
    }
  } finally {
    document.documentElement.lang = old
  }
})

it('uses the same local double-star asset as the default icon and the first-paint fallback', () => {
  expect(aiMask(DEFAULT_PREFERENCES.ai.icon)).toBe(`url("${sparkles}")`)
  expect(aiMask('robot')).not.toBe(aiMask('sparkles'))
})
