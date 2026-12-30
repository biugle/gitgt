import { expect, it, vi } from 'vitest'
import { aiApi, type AgentModel } from './api'
import { publishAgents } from './availability'
import { discoverAgents, discoverModels, effortOptions, modelOptions, nativeModel } from './models'
import { normalizeAi } from './preferences'

it('keeps the default label, reasoning and context aligned with the selected account model', () => {
  const config = normalizeAi({ enabled: true, agent: 'codex' })
  const catalog = [
    { id: 'a', label: 'A', efforts: ['low'], contextWindow: 10000 },
    { id: 'b', label: 'B', efforts: ['medium'], contextWindow: 20000, isDefault: true },
  ]
  for (const choices of [catalog, [...catalog].reverse()]) {
    expect(modelOptions(config, choices, 'en')[0].options[0].label).toContain(' · B')
    expect(effortOptions(config, choices)).toEqual(['medium'])
    expect(nativeModel(config, choices)?.contextWindow).toBe(20000)
    expect(effortOptions({ ...config, model: 'a' }, choices)).toEqual(['low'])
    expect(nativeModel({ ...config, model: 'b', provider: 'other' }, choices)).toBeUndefined()
  }
})

it('keeps the newest model discovery after redetection and ignores stale completions', async () => {
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  const detect = vi
    .spyOn(aiApi, 'detect')
    .mockResolvedValue([
      { id: 'codex', name: 'Codex', installed: true, supported: true, version: 'test' },
    ])
  let finishOld!: (models: AgentModel[]) => void
  const models = vi
    .spyOn(aiApi, 'models')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve
        }),
    )
    .mockResolvedValueOnce([{ id: 'new', label: 'New', efforts: ['medium'] }])
  try {
    await discoverAgents(true)
    const old = discoverModels(settings)
    await discoverAgents(true)
    const fresh = await discoverModels(settings)
    finishOld([{ id: 'old', label: 'Old', efforts: [] }])
    await old
    expect(await discoverModels(settings)).toEqual(fresh)
    expect(models).toHaveBeenCalledTimes(2)
    expect(detect).toHaveBeenCalledTimes(2)
  } finally {
    vi.restoreAllMocks()
  }
})

it('uses the selected Agent capability for custom provider reasoning levels', () => {
  const settings = normalizeAi({
    enabled: true,
    agent: 'opencode',
    provider: 'custom',
    model: 'model',
    providers: [
      { id: 'custom', agent: 'opencode', baseUrl: 'https://example.invalid', models: ['model'] },
    ],
  })
  expect(effortOptions(settings, [])).toEqual([])
  expect(
    effortOptions(settings, [{ id: 'local', label: 'Local', efforts: ['low', 'high'] }]),
  ).toEqual(['low', 'high'])
})

it('rejects stale or imported custom Antigravity routes before starting a connection test', async () => {
  await expect(
    aiApi.run({
      id: 'test',
      root: null,
      label: 'Test',
      prompt: 'OK',
      fingerprint: '',
      full: false,
      conversation: false,
      scope: { kind: 'chat' },
      route: { agent: 'antigravity', provider: 'custom', model: 'custom', effort: '' },
    }),
  ).rejects.toMatchObject({ code: 'ai.taskUnavailable' })
})

it.each(['antigravity', 'deepseek', 'pi'])(
  'coalesces %s discovery per model and bounds parallel task probes',
  async (agent) => {
    const settings = normalizeAi({ agent, enabled: true })
    publishAgents([{ id: agent, name: agent, version: '', installed: true, supported: true }])
    let active = 0
    let peak = 0
    const models = vi.spyOn(aiApi, 'models').mockImplementation(async ({ model }) => {
      peak = Math.max(peak, ++active)
      await Promise.resolve()
      active--
      return [{ id: model, label: model, efforts: [model + '-only'] }]
    })
    try {
      const ids = ['first', 'second', 'first', 'third', 'fourth', 'third']
      const results = await Promise.all(ids.map((model) => discoverModels({ ...settings, model })))
      expect(peak).toBeLessThanOrEqual(2)
      expect(models).toHaveBeenCalledTimes(new Set(ids).size)
      expect(results.map((list) => list[0].efforts[0])).toEqual(ids.map((id) => id + '-only'))
    } finally {
      publishAgents([])
      vi.restoreAllMocks()
    }
  },
)

it('does not probe a restored route when its CLI is missing or incompatible', async () => {
  const saved = normalizeAi({ enabled: true, agent: 'antigravity', model: 'saved' })
  const models = vi.spyOn(aiApi, 'models').mockResolvedValue([])
  const available = { id: 'codex', name: 'Codex', version: '', installed: true, supported: true }
  try {
    for (const installed of [false, true]) {
      publishAgents([
        available,
        { ...available, id: saved.agent, installed, supported: !installed },
      ])
      expect(await discoverModels(saved)).toEqual([])
    }
    expect(models).not.toHaveBeenCalled()
  } finally {
    publishAgents([])
    vi.restoreAllMocks()
  }
})

it('waits for re-detection before asking the selected installation for its catalog', async () => {
  const settings = normalizeAi({ enabled: true, agent: 'codex' })
  let finish!: () => void
  vi.spyOn(aiApi, 'detect').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve([
            { id: 'codex', name: 'Codex', version: 'new', installed: true, supported: true },
          ])
      }),
  )
  const models = vi
    .spyOn(aiApi, 'models')
    .mockResolvedValue([{ id: 'current', label: 'Current', efforts: [] }])
  try {
    const detection = discoverAgents(true)
    const requested = discoverModels(settings)
    expect(models).not.toHaveBeenCalled()
    finish()
    await detection
    expect((await requested)[0].id).toBe('current')
    expect(await discoverModels(settings)).toEqual(await requested)
    expect(models).toHaveBeenCalledTimes(1)
  } finally {
    vi.restoreAllMocks()
  }
})
