import { expect, it, vi } from 'vitest'
import { aiApi, type AgentModel } from './api'
import { discoverAgents, discoverModels, effortOptions } from './models'
import { normalizeAi } from './preferences'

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
