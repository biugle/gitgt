import { expect, it, vi } from 'vitest'
vi.mock('../../lib/api', () => ({ native: true }))
import { loadShellCatalog, translate } from '../../i18n'
import { DEFAULT_PREFERENCES } from '../../lib/settings'
import { agentImages, aiMask } from './icons'
import sparkles from './sparkles.svg?inline'
import { aiApi, errorMessage, type AgentModel } from './api'
import { publishAgents } from './availability'
import { bindAiSettings, renderAiSettings } from './settings-view'
import { normalizeAi } from './preferences'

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
      expect(errorMessage({ code: 'ai.modelUnavailable', params: {} })).toBe(
        translate(locale, '模型不可用'),
      )
      expect(errorMessage({ code: 'ai.credentialsMissing', params: {} })).toBe(
        translate(locale, 'Agent 缺少凭据'),
      )
    }
  } finally {
    document.documentElement.lang = old
  }
})

it.each([
  ['antigravity', 'Antigravity CLI'],
  ['deepseek', 'DeepSeek Harness'],
  ['zcode', 'ZCode'],
  ['pi', 'Pi'],
])(
  'uses %s for native discovery and connection tests without offering it as a custom provider adapter',
  async (agent, name) => {
    const route = { agent, provider: '', model: 'local', effort: '' }
    const preferences = { ...DEFAULT_PREFERENCES, ai: normalizeAi({ enabled: true, ...route }) }
    const root = document.body.appendChild(document.createElement('div'))
    publishAgents([
      { id: route.agent, name, installed: true, supported: true, version: '' },
      { id: 'gemini', name: 'Gemini CLI', installed: true, supported: true, version: '' },
    ])
    const models = vi
      .spyOn(aiApi, 'models')
      .mockResolvedValue([{ id: 'local', label: 'Local model', efforts: [] }])
    const run = vi.spyOn(aiApi, 'run').mockResolvedValue({ text: 'OK', recovered: false })
    try {
      root.innerHTML = renderAiSettings(preferences)
      bindAiSettings(root, preferences, vi.fn())
      await vi.waitFor(() =>
        expect(root.querySelector('[data-ai-model]')?.textContent).toContain('Local model'),
      )
      expect(models).toHaveBeenCalledWith(
        expect.objectContaining({ agent: route.agent, provider: '' }),
      )
      expect(root.querySelector<HTMLSelectElement>('[data-ai-agent]')?.value).toBe(route.agent)
      expect(root.querySelector('[data-ai-agent-list]')?.textContent).toContain(name)
      expect(root.querySelector('[data-ai-agent] option[value="gemini"]')?.textContent).toBe(
        'Gemini CLI',
      )
      expect(agentImages[route.agent]).toBeTruthy()
      expect(root.querySelector('.ai-agent-logo-mask')?.getAttribute('style')).toContain(
        agentImages[route.agent],
      )
      expect(root.querySelector(`[data-provider-agents] option[value="${agent}"]`)).toBeNull()
      root.querySelector<HTMLButtonElement>('[data-ai-test]')!.click()
      await vi.waitFor(() =>
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ route, providerConfig: undefined }),
        ),
      )
    } finally {
      root.remove()
      models.mockRestore()
      run.mockRestore()
      publishAgents([])
    }
  },
)

it.each(['complete', 'pending'])(
  'drops a %s connection test when re-detection replaces the same Agent',
  async (state) => {
    const preferences = {
      ...DEFAULT_PREFERENCES,
      locale: 'zh-CN' as const,
      ai: normalizeAi({ enabled: true, agent: 'opencode' }),
    }
    const root = document.body.appendChild(document.createElement('div'))
    const agent = { id: 'opencode', name: 'OpenCode', installed: true, supported: true }
    publishAgents([{ ...agent, version: '1' }])
    vi.spyOn(aiApi, 'detect').mockResolvedValue([{ ...agent, version: '2' }])
    vi.spyOn(aiApi, 'models').mockResolvedValue([])
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    vi.spyOn(aiApi, 'run').mockImplementation(async () => {
      await pending
      return { text: 'OK', recovered: false }
    })
    try {
      root.innerHTML = renderAiSettings(preferences)
      bindAiSettings(root, preferences, vi.fn())
      const test = root.querySelector<HTMLButtonElement>('[data-ai-test]')!
      const message = root.querySelector<HTMLElement>('[data-ai-default-test-result]')!
      await vi.waitFor(() => expect(test.disabled).toBe(false))
      test.click()
      expect(message.dataset.status).toBe('pending')
      if (state === 'complete') {
        finish()
        await vi.waitFor(() => expect(message.dataset.status).toBe('success'))
      }
      root.querySelector<HTMLButtonElement>('[data-ai-redetect]')!.click()
      await vi.waitFor(() =>
        expect(root.querySelector('[data-ai-agent-list]')?.textContent).toContain('2'),
      )
      finish()
      await vi.waitFor(() => expect(test.disabled).toBe(false))
      expect(message.textContent).toBe('')
      expect(message.dataset.status).toBeUndefined()
    } finally {
      finish()
      root.remove()
      publishAgents([])
      vi.restoreAllMocks()
    }
  },
)

it.each(['success', 'failure'])(
  'allows another Agent scan while models load and ignores a late catalog %s',
  async (outcome) => {
    const preferences = {
      ...DEFAULT_PREFERENCES,
      locale: 'zh-CN' as const,
      ai: { ...DEFAULT_PREFERENCES.ai, enabled: true, agent: 'opencode' },
    }
    const root = document.createElement('div')
    document.body.append(root)
    const detect = vi
      .spyOn(aiApi, 'detect')
      .mockResolvedValue([
        { id: 'opencode', name: 'OpenCode', version: '1', installed: true, supported: true },
      ])
    let finish!: () => void
    const pending = new Promise<AgentModel[]>((resolve, reject) => {
      finish = () =>
        outcome === 'success'
          ? resolve([{ id: 'old', label: 'Old', efforts: [] }])
          : reject(new Error('stale failure'))
    })
    const models = vi
      .spyOn(aiApi, 'models')
      .mockReturnValueOnce(pending)
      .mockResolvedValue([{ id: 'fresh', label: 'Fresh', efforts: [] }])
    try {
      root.innerHTML = renderAiSettings(preferences)
      bindAiSettings(root, preferences, vi.fn(), Promise.resolve())
      const scan = root.querySelector<HTMLButtonElement>('[data-ai-redetect]')!
      const agent = root.querySelector<HTMLSelectElement>('[data-ai-agent]')!
      const model = root.querySelector<HTMLSelectElement>('[data-ai-model]')!
      const test = root.querySelector<HTMLButtonElement>('[data-ai-test]')!
      const list = root.querySelector('[data-ai-agent-list]')!
      const message = root.querySelector('[data-ai-default-test-result]')!
      await vi.waitFor(() => expect(models).toHaveBeenCalledOnce())
      expect(scan.disabled).toBe(false)
      expect(list.textContent).toContain('OpenCode')
      detect.mockRejectedValueOnce(new Error('probe failed'))
      scan.click()
      await vi.waitFor(() => expect(message.textContent).toBe('probe failed'))
      expect(list.textContent).toBe('')
      expect([agent.disabled, model.disabled, test.disabled]).toEqual([true, true, true])
      scan.click()
      await vi.waitFor(() => expect(model.textContent).toContain('Fresh'))
      finish()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(model.textContent).toContain('Fresh')
      expect(model.textContent).not.toContain('Old')
      expect(message.textContent).toBe('')
      expect([agent.disabled, model.disabled, test.disabled]).toEqual([false, false, false])
    } finally {
      finish()
      root.remove()
      publishAgents([])
      vi.restoreAllMocks()
    }
  },
)

it('uses the same local double-star asset as the default icon and the first-paint fallback', () => {
  expect(aiMask(DEFAULT_PREFERENCES.ai.icon)).toBe(`url("${sparkles}")`)
  expect(aiMask('robot')).not.toBe(aiMask('sparkles'))
})

it('offers installed task models on expansion and resets one or all overrides without changing global settings', async () => {
  const ai = {
    ...DEFAULT_PREFERENCES.ai,
    enabled: true,
    agent: 'codex',
    model: 'main',
    taskRoutes: { risk: { agent: 'claude', model: 'deep' }, check: { effort: 'high' } },
  }
  const preferences = { ...DEFAULT_PREFERENCES, locale: 'zh-CN' as const, ai }
  const root = document.createElement('div')
  document.body.append(root)
  publishAgents(
    ['codex', 'claude', 'gemini'].map((id) => ({
      id,
      name: id,
      version: '1',
      installed: id !== 'gemini',
      supported: true,
    })),
  )
  const models = vi
    .spyOn(aiApi, 'models')
    .mockResolvedValue([{ id: 'deep', label: 'Deep', efforts: ['high'] }])
  const save = vi.fn().mockResolvedValue(true)
  try {
    root.innerHTML = renderAiSettings(preferences)
    bindAiSettings(root, preferences, save)
    const details = root.querySelector<HTMLDetailsElement>('[data-task-models]')!
    expect(details.open).toBe(false)
    expect(details.querySelectorAll('[data-ai-task]')).toHaveLength(10)
    await vi.waitFor(() => expect(models).toHaveBeenCalledTimes(1))
    details.open = true
    details.dispatchEvent(new Event('toggle'))
    await vi.waitFor(() => expect(models).toHaveBeenCalledTimes(2))
    const row = details.querySelector<HTMLElement>('[data-ai-task="risk"]')!
    const agent = row.querySelector('select')!
    expect(Array.from(agent.options, (option) => option.value)).toEqual(['', 'codex', 'claude'])
    expect(agent.value).toBe('claude')
    row.querySelector('button')!.click()
    expect(save).toHaveBeenLastCalledWith({
      ai: { ...ai, taskRoutes: { check: { effort: 'high' } } },
    })
    details.querySelector<HTMLButtonElement>('[data-reset-tasks]')!.click()
    expect(save).toHaveBeenLastCalledWith({ ai: { ...ai, taskRoutes: {} } })
    root.querySelector<HTMLButtonElement>('[data-ai-switch="assistantEnabled"]')!.click()
    expect(save).toHaveBeenLastCalledWith({ ai: { ...ai, assistantEnabled: true } })
  } finally {
    root.remove()
    models.mockRestore()
    publishAgents([])
  }
})

it('lists an installed older CLI as needing an update and keeps it out of usable routes', async () => {
  await loadShellCatalog('zh-CN')
  const agent = 'antigravity'
  const preferences = {
    ...DEFAULT_PREFERENCES,
    locale: 'zh-CN' as const,
    ai: normalizeAi({ enabled: true, agent, taskRoutes: { summary: { agent } } }),
  }
  const root = document.body.appendChild(document.createElement('div'))
  publishAgents([
    { id: agent, name: 'Antigravity CLI', version: 'old', installed: true, supported: false },
    { id: 'codex', name: 'Codex', version: '', installed: true, supported: true },
    { id: 'cursor', name: 'Cursor Agent', version: '', installed: false, supported: false },
    { id: 'claude', name: 'Claude Code', version: '', installed: false, supported: true },
  ])
  const models = vi.spyOn(aiApi, 'models').mockResolvedValue([])
  try {
    root.innerHTML = renderAiSettings(preferences)
    bindAiSettings(root, preferences, vi.fn())
    await vi.waitFor(() =>
      expect(root.querySelector('[data-ai-agent] option[value="codex"]')).not.toBeNull(),
    )
    const rows = Array.from(root.querySelectorAll('.ai-agent-line'), (line) => line.textContent)
    expect(rows).toEqual([
      expect.stringMatching(/Antigravity CLI.*需要更新/),
      expect.stringMatching(/Codex.*已安装/),
      expect.stringMatching(/Claude Code.*未安装/),
    ])
    expect(root.querySelector('[data-ai-agent] option[value="antigravity"]')).toBeNull()
    expect(root.querySelector<HTMLButtonElement>('[data-ai-test]')?.disabled).toBe(true)
    expect(root.querySelector<HTMLSelectElement>('[data-ai-model]')?.disabled).toBe(true)
    const tasks = root.querySelector<HTMLDetailsElement>('[data-task-models]')!
    tasks.open = true
    tasks.dispatchEvent(new Event('toggle'))
    expect(
      tasks.querySelector<HTMLOptionElement>('[data-ai-task="summary"] option[value="antigravity"]')
        ?.disabled,
    ).toBe(true)
    expect(models).not.toHaveBeenCalled()
    tasks.open = false
    tasks.dispatchEvent(new Event('toggle'))
  } finally {
    root.remove()
    models.mockRestore()
    publishAgents([])
  }
})
