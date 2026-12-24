import { describe, expect, it } from 'vitest'
import {
  accessibleAiGradient,
  AI_PRESETS,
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
    const saved = normalizeAi({
      enabled: true,
      autoCommit: false,
      statusBar: true,
      color: 'invalid',
      customColor: 'url(https://example.invalid)',
      future: 42,
    })
    expect(saved).toMatchObject({
      enabled: true,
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
    const groups = modelOptions(settings, [{ id: 'same', label: 'Same', efforts: ['high'] }])
    expect(
      groups
        .flatMap((group) => group.options)
        .filter((model) => model.id === 'same')
        .map((model) => model.provider),
    ).toEqual(['', 'office'])
    expect(modelSelection(modelValue('office', 'same'))).toEqual({
      provider: 'office',
      model: 'same',
    })
    expect(modelValue('office', 'same')).not.toBe(modelValue('', 'same'))
  })

  it('keeps native effort IDs and uses the selected model capability', () => {
    const settings = normalizeAi({ agent: 'codex', model: 'known' })
    const catalog = [{ id: 'known', label: 'Known', efforts: ['high', 'xhigh'] }]
    expect(effortOptions(settings, catalog)).toEqual(['high', 'xhigh'])
    expect(effortLabel('en', '')).toBe('Default')
    expect(effortLabel('en', 'xhigh')).toBe('Extra high')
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
