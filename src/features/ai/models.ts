import { translate, type Key } from '../../i18n'
import type { Locale } from '../../shared/locale'
import { aiApi, type AgentInfo, type AgentModel } from './api'
import { aiRoute, type AiPreferences } from './preferences'

import { detectedAgents, publishAgents } from './availability'
export { isAiAvailable } from './availability'

let discovery: Promise<AgentInfo[]> | undefined
const models = new Map<string, { models: AgentModel[]; expires: number }>()
const CATALOG_TTL = 5 * 60 * 1000
const pendingModels = new Map<string, Promise<AgentModel[]>>()
let catalogGeneration = 0

export async function discoverAgents(force = false) {
  if (discovery) return discovery
  if (force) {
    catalogGeneration++
    publishAgents([])
    models.clear()
    pendingModels.clear()
  }
  if (detectedAgents().length) return detectedAgents()
  discovery ??= aiApi
    .detect()
    .then(publishAgents)
    .catch((error) => {
      publishAgents([])
      throw error
    })
    .finally(() => {
      discovery = undefined
    })
  return discovery
}

export async function discoverModels(settings: AiPreferences) {
  if (!settings.agent) return []
  const key = settings.agent
  const loaded = models.get(key)
  if (loaded && loaded.expires > Date.now()) return loaded.models
  const pending = pendingModels.get(key)
  if (pending) return pending
  const generation = catalogGeneration
  const task = aiApi
    .models({ ...aiRoute(settings), provider: '', model: '', effort: '' })
    .then((result) => {
      if (generation === catalogGeneration) {
        if (models.size >= 12) models.clear()
        models.set(key, { models: result, expires: Date.now() + CATALOG_TTL })
      }
      return result
    })
    .finally(() => {
      if (pendingModels.get(key) === task) pendingModels.delete(key)
    })
  pendingModels.set(key, task)
  return task
}

export function modelOptions(
  settings: AiPreferences,
  catalog: AgentModel[],
): { label: string; options: (AgentModel & { provider: string })[] }[] {
  return [
    {
      label: 'Agent',
      options: [{ id: '', label: '', efforts: [] }, ...catalog].map((model) => ({
        ...model,
        provider: '',
      })),
    },
    ...settings.providers
      .filter((provider) =>
        (provider.agents?.length ? provider.agents : [provider.agent]).includes(settings.agent),
      )
      .map((provider) => ({
        label: provider.name || provider.baseUrl,
        options: provider.models.map((id) => ({
          id,
          label: id,
          provider: provider.id,
          efforts: agentEfforts(settings.agent, catalog),
        })),
      })),
  ]
}
export const modelValue = (provider: string, model: string) => JSON.stringify([provider, model])
export function modelSelection(value: string) {
  const [provider, model] = JSON.parse(value) as [string, string]
  return { provider, model }
}

const effortKeys: Record<string, Key> = {
  minimal: '最小',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
  ultra: '超高',
}
export function effortLabel(locale: Locale, effort: string) {
  const key = effort ? effortKeys[effort] : '默认'
  return key ? translate(locale, key) : effort
}
export function effortOptions(settings: AiPreferences, catalog: AgentModel[]) {
  const selected = modelOptions(settings, catalog)
    .flatMap((group) => group.options)
    .find((model) => model.id === settings.model && model.provider === settings.provider)
  if (settings.model && selected) return selected.efforts
  return agentEfforts(settings.agent, catalog)
}

function agentEfforts(agent: string, catalog: AgentModel[]) {
  const levels = Array.from(new Set(catalog.flatMap((model) => model.efforts)))
  return levels.length
    ? levels
    : agent === 'codex'
      ? ['low', 'medium', 'high', 'xhigh']
      : agent === 'claude'
        ? ['low', 'medium', 'high', 'xhigh', 'max']
        : []
}
