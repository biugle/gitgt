import { translate, type Key } from '../../i18n'
import type { Locale } from '../../shared/locale'
import { aiApi, type AgentInfo, type AgentModel } from './api'
import { aiRoute, type AiPreferences, type AiRoute } from './preferences'

import {
  detectedAgents,
  publishAgents,
  modelRevision,
  invalidateModels,
  knownUnavailable,
} from './availability'
export { isAiAvailable } from './availability'

let discovery: Promise<AgentInfo[]> | undefined
const models = new Map<string, { models: AgentModel[]; expires: number }>()
const CATALOG_TTL = 5 * 60 * 1000
const pendingModels = new Map<string, Promise<AgentModel[]>>()
let catalogGeneration = modelRevision()

export async function discoverAgents(force = false) {
  if (discovery) return discovery
  if (force) {
    invalidateModels()
    publishAgents([])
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

// These CLIs report reasoning levels only for the model active in the probe session.
export const catalogModel = (route: AiRoute) =>
  !route.provider && ['antigravity', 'deepseek', 'pi'].includes(route.agent) ? route.model : ''

export async function discoverModels(settings: AiPreferences): Promise<AgentModel[]> {
  if (!settings.agent) return []
  // A rescan may switch to a different CLI. Do not populate the new cache from the previous one.
  if (discovery) await discovery
  if (knownUnavailable(settings.agent)) return []
  if (catalogGeneration !== modelRevision()) {
    catalogGeneration = modelRevision()
    models.clear()
    pendingModels.clear()
  }
  const model = catalogModel(settings)
  const key = JSON.stringify([settings.agent, model])
  const loaded = models.get(key)
  if (loaded && loaded.expires > Date.now()) return loaded.models
  const pending = pendingModels.get(key)
  if (pending) return pending
  const generation = catalogGeneration
  // Expanded task settings can reference many different models on a single Agent.
  if (model && pendingModels.size >= 2) {
    await Promise.race(pendingModels.values()).catch(() => {})
    return generation === modelRevision() ? discoverModels(settings) : []
  }
  const task = aiApi
    .models({ ...aiRoute(settings), provider: '', model, effort: '' })
    .then((result) => {
      if (generation === modelRevision()) {
        if (models.size >= 12) models.delete(models.keys().next().value!)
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

type ModelOption = Pick<AgentModel, 'id' | 'label' | 'configured'> & { provider: string }

export function nativeModel(route: AiRoute, catalog: AgentModel[]) {
  if (!route.provider)
    return catalog.find((entry) => (route.model ? entry.id === route.model : entry.isDefault))
}

export function modelOptions(settings: AiPreferences, catalog: AgentModel[], locale: Locale) {
  const current = catalog.find((entry) => entry.isDefault)
  const fallback = translate(locale, '默认')
  const groups: { label: string; options: ModelOption[] }[] = [
    {
      label: 'Agent',
      options: [
        {
          id: '',
          label: current ? `${fallback} · ${current.label || current.id}` : fallback,
          provider: '',
        },
        ...catalog.map(({ id, label, configured }) => ({ id, label, configured, provider: '' })),
      ],
    },
    ...settings.providers
      .filter((provider) =>
        (provider.agents?.length ? provider.agents : [provider.agent]).includes(settings.agent),
      )
      .map((provider) => ({
        label: provider.name || provider.baseUrl,
        options: provider.models.map((id) => ({ id, label: id, provider: provider.id })),
      })),
  ]
  // Keep the saved selection visible even when a catalog is incomplete or unavailable.
  const { model, provider } = settings
  if (
    model &&
    !groups.some((group) =>
      group.options.some((option) => option.id === model && option.provider === provider),
    )
  )
    groups.push({
      label: translate(locale, '已保存'),
      options: [
        {
          id: model,
          label: catalog.length || provider ? `${model} · ${translate(locale, '未列出')}` : model,
          provider,
        },
      ],
    })
  return groups
}
export const modelValue = (provider: string, model: string) => JSON.stringify([provider, model])
export function modelSelection(value: string) {
  const [provider, model] = JSON.parse(value) as [string, string]
  return { provider, model }
}

const effortKeys: Record<string, Key> = {
  none: '无推理',
  off: '无推理',
  extra: '增强推理',
  minimal: '最小',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最大',
  ultra: '超高',
  persistent: '持续推理',
}
export function effortLabel(locale: Locale, effort: string) {
  const key = effort ? effortKeys[effort.toLowerCase()] : '默认'
  return key ? translate(locale, key) : effort
}
export function effortOptions(settings: AiPreferences, catalog: AgentModel[]) {
  const selected = nativeModel(settings, catalog)
  if (selected) return selected.efforts
  const { agent } = settings
  const levels = Array.from(new Set(catalog.flatMap((model) => model.efforts)))
  return levels.length
    ? levels
    : agent === 'codex'
      ? ['low', 'medium', 'high', 'xhigh']
      : agent === 'claude'
        ? ['low', 'medium', 'high', 'xhigh', 'max']
        : []
}
