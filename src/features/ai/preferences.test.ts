import { loadShellCatalog } from '../../i18n'
import { THEME_OPTIONS, loadPalette } from '../../theme/palettes'
import { describe, expect, it } from 'vitest'
import {
  accessibleAiGradient,
  AI_PRESETS,
  AI_TASKS,
  aiRoute,
  taskRoute,
  AI_CONTEXT_DAYS,
  AI_ICONS,
  DEFAULT_AI,
  normalizeAi,
  validAiColor,
} from './preferences'
import {
  modelOptions,
  modelSelection,
  modelValue,
  effortLabel,
  effortOptions,
  isAiAvailable,
} from './models'

describe('optional AI preferences', () => {
  it('defaults legacy settings off and preserves independently valid options', () => {
    expect(normalizeAi(undefined)).toEqual(DEFAULT_AI)
    expect(DEFAULT_AI.aoraEnabled).toBe(true)
    const saved = normalizeAi({
      enabled: true,
      aoraEnabled: false,
      autoCommit: false,
      statusBar: true,
      color: 'invalid',
      customColor: 'url(https://example.invalid)',
      future: 42,
    })
    expect(saved).toMatchObject({
      enabled: true,
      aoraEnabled: false,
      autoCommit: false,
      statusBar: true,
      color: 'gold',
      customColor: DEFAULT_AI.customColor,
      future: 42,
    })
  })

  it('requires an enabled, installed and supported selected Agent for project UI', () => {
    const choices = [{ id: 'codex', name: 'Codex', version: '', installed: true, supported: true }]
    for (const enabled of [false, true]) {
      for (const installed of [false, true]) {
        for (const supported of [false, true]) {
          for (const agent of ['', 'codex', 'claude']) {
            expect(
              isAiAvailable(normalizeAi({ enabled, agent }), [
                { ...choices[0], installed, supported },
              ]),
            ).toBe(enabled && installed && supported && agent === 'codex')
          }
        }
      }
    }
    expect(isAiAvailable(normalizeAi({ enabled: true, agent: 'codex' }), [])).toBe(false)
  })

  it('defaults context retention to three days and accepts only the configured choices', () => {
    for (const contextDays of AI_CONTEXT_DAYS)
      expect(normalizeAi({ contextDays }).contextDays).toBe(contextDays)
    for (const contextDays of [undefined, null, 0, 2, 100, '7'])
      expect(normalizeAi({ contextDays }).contextDays).toBe(3)
  })

  it.each(['antigravity', 'deepseek', 'zcode', 'pi'])(
    'keeps %s native across global, task and imported provider preferences',
    (agent) => {
      const route = { agent, model: 'native', effort: 'high', provider: '' }
      const settings = normalizeAi({
        enabled: true,
        ...route,
        providers: [
          { id: 'local', agent: route.agent, models: ['third-party'] },
          { id: 'mixed', agent: route.agent, agents: [route.agent, 'codex'], models: ['custom'] },
          { id: 'legacy', agent: 'gemini', agents: ['copilot', 'cursor'], models: ['legacy'] },
        ],
      })
      expect(aiRoute(settings)).toEqual(route)
      expect(settings.providers.map(({ agent, agents }) => [agent, agents])).toEqual([
        ['', []],
        ['codex', ['codex']],
        ['gemini', ['gemini', 'copilot', 'cursor']],
      ])
      const catalog = [{ id: route.model, label: 'Native', efforts: ['high'] }]
      expect(
        modelOptions(settings, catalog, 'en').flatMap((group) =>
          group.options.map((option) => option.id),
        ),
      ).toEqual(['', 'native'])
      expect(effortOptions(settings, catalog)).toEqual(['high'])
      for (const task of AI_TASKS) {
        expect(taskRoute(settings, task)).toEqual(route)
        const overrides = normalizeAi({
          agent: 'codex',
          provider: 'mixed',
          model: 'custom',
          taskRoutes: { [task]: route },
        })
        expect(taskRoute(overrides, task)).toEqual(route)
      }
    },
  )

  it('migrates unsupported agents and normalizes the five icon choices', () => {
    for (const icon of AI_ICONS) expect(normalizeAi({ icon }).icon).toBe(icon)
    expect(
      normalizeAi({ agent: 'codex', model: 'codex-auto-review', effort: 'high' }),
    ).toMatchObject({ model: '', effort: '' })
    expect(normalizeAi({ icon: 'url(bad)', agent: 'custom-acp', model: 'old' })).toMatchObject({
      icon: DEFAULT_AI.icon,
      agent: '',
      model: '',
    })
  })

  it('uses the selected source even when native and custom models share an ID', () => {
    const settings = normalizeAi({
      agent: 'codex',
      provider: 'office',
      model: 'same',
      providers: [
        {
          id: 'office',
          agent: 'codex',
          name: 'Office',
          baseUrl: 'https://example.invalid/v1',
          models: ['same', 'same'],
        },
        { id: 'other', agent: 'claude', name: 'Other', models: ['same'] },
      ],
    })
    const catalog = [
      { id: 'same', label: 'Same', efforts: ['high'] },
      { id: 'other', label: 'Other', efforts: ['low', 'high'] },
    ]
    const groups = modelOptions(settings, catalog, 'en')
    expect(
      groups
        .flatMap((group) => group.options)
        .filter((model) => model.id === 'same')
        .map((model) => model.provider),
    ).toEqual(['', 'office'])
    expect(effortOptions(settings, catalog)).toEqual(['high', 'low'])
    expect(effortOptions({ ...settings, provider: '' }, catalog)).toEqual(['high'])
    const missing = modelOptions({ ...settings, provider: 'removed' }, catalog, 'en')
    expect(missing.at(-1)?.options[0].label).toContain('Not listed')
    expect(missing[0].options.every((entry) => !entry.provider)).toBe(true)
    expect(
      missing.flatMap((group) => group.options.map(({ id, provider }) => [id, provider])),
    ).toEqual([
      ['', ''],
      ['same', ''],
      ['other', ''],
      ['same', 'office'],
      ['same', 'removed'],
    ])
    expect(modelSelection(modelValue('office', 'same'))).toEqual({
      provider: 'office',
      model: 'same',
    })
    expect(modelValue('office', 'same')).not.toBe(modelValue('', 'same'))
  })

  it('keeps native effort IDs and uses the selected model capability', async () => {
    await loadShellCatalog('zh-CN')
    const settings = normalizeAi({ agent: 'codex', model: 'known' })
    const efforts = ['high', 'xhigh', 'persistent', 'future-level']
    const catalog = [{ id: 'known', label: 'Known', efforts }]
    expect(effortOptions(settings, catalog)).toEqual(efforts)
    expect(effortLabel('en', '')).toBe('Default')
    expect(effortLabel('en', 'xhigh')).toBe('Extra high')
    expect(effortLabel('en', 'persistent')).toBe('Persistent')
    expect(effortLabel('zh-CN', 'persistent')).toBe('持续')
    expect(effortLabel('en', 'future-level')).toBe('future-level')
    const levels = ['None', 'Low', 'Medium', 'High', 'Extra', 'Max', 'Future']
    const agy = normalizeAi({ agent: 'antigravity', model: 'local', effort: 'Extra' })
    expect(agy.effort).toBe('Extra')
    expect(effortOptions(agy, [{ id: 'local', label: 'Local', efforts: levels }])).toEqual(levels)
    expect(levels.map((level) => effortLabel('en', level))).toEqual([
      'None',
      'Low',
      'Medium',
      'High',
      'Extra',
      'Maximum',
      'Future',
    ])
    for (const id of ['None', 'none']) expect(effortLabel('zh-CN', id)).toBe('无')
    for (const id of ['Extra', 'extra']) expect(effortLabel('zh-CN', id)).toBe('增强')
  })

  it('accepts bounded local gradient syntax and rejects CSS injection', () => {
    expect(validAiColor('#d8a85a')).toBe(true)
    expect(validAiColor('linear-gradient(135deg, #F4CE77, #F2A7CE)')).toBe(true)
    for (const input of [
      'url(https://example.invalid)',
      '#fff;display:none',
      'linear-gradient(red, url(x))',
      'linear-gradient(#abcdef)',
    ]) {
      expect(validAiColor(input)).toBe(false)
    }
    for (const color of Object.keys(AI_PRESETS)) {
      const settings = normalizeAi({ color })
      expect(validAiColor(accessibleAiGradient(settings, '#ffffff', false))).toBe(true)
      expect(validAiColor(accessibleAiGradient(settings, '#191919', true))).toBe(true)
    }
  })
})

it('checks AI label, dialog title and caption contrast for every shipped palette and accent', async () => {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const linear = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
  }
  for (const option of THEME_OPTIONS) {
    const palette = await loadPalette(option.id, option.dark ? 'dark' : 'light')
    expect(palette.id).toBe(option.id)
    const bg = luminance(palette.ui.panel)
    for (const color of [...Object.keys(AI_PRESETS), 'custom']) {
      const settings = normalizeAi({
        color,
        customColor: 'linear-gradient(135deg, #000000, #ffffff)',
      })
      const stops = accessibleAiGradient(settings, palette.ui.panel, palette.dark).match(
        /#[\da-f]{6}/gi,
      )!
      for (const stop of stops) {
        const fg = luminance(stop)
        expect(
          (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
          option.id + ' ' + color,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  }
})

it('inherits the global model per task and keeps explicit sources independent of global changes', () => {
  const defaults = normalizeAi({
    agent: 'codex',
    model: 'main',
    provider: 'custom',
    effort: 'medium',
  })
  expect(defaults.assistantEnabled).toBe(false)
  expect(AI_TASKS).toHaveLength(10)
  for (const task of AI_TASKS) expect(taskRoute(defaults, task)).toEqual(aiRoute(defaults))
  const settings = normalizeAi({
    ...defaults,
    taskRoutes: {
      risk: { effort: 'high' },
      commitDraft: { agent: 'claude', model: 'light' },
      assistant: { agent: 'codex' },
      compare: { agent: 'codex', provider: 'gone', model: 'deep' },
      future: { field: true },
    },
  })
  expect(taskRoute(settings, 'risk')).toEqual({ ...aiRoute(defaults), effort: 'high' })
  expect(taskRoute(settings, 'commitDraft')).toEqual({
    agent: 'claude',
    model: 'light',
    provider: '',
    effort: '',
  })
  expect(taskRoute(settings, 'assistant')).toEqual({
    agent: 'codex',
    model: '',
    provider: '',
    effort: '',
  })
  expect(taskRoute({ ...settings, agent: 'claude' }, 'compare')).toEqual({
    agent: 'codex',
    model: 'deep',
    provider: 'gone',
    effort: '',
  })
  expect(normalizeAi(settings).taskRoutes).toEqual(settings.taskRoutes)
  expect(settings.taskRoutes).toMatchObject({ future: { field: true } })
})
