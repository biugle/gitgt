import { expect, it } from 'vitest'
import { loadShellCatalog, translate } from '../../i18n'
import { DEFAULT_PREFERENCES } from '../../lib/settings'
import { renderAiSettings } from './settings-view'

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
  }
})
