import { preferences as productPreferences } from '../../../app.config.json'

export type AiProvider = {
  id: string
  name: string
  agent: string
  /** Compatible local protocol adapters. `agent` remains the legacy primary value. */
  agents?: string[]
  baseUrl: string
  models: string[]
}

export type AiRoute = {
  agent: string
  provider: string
  model: string
  effort: string
}
export const AI_TASKS = [
  'chat',
  'commitDraft',
  'summary',
  'check',
  'risk',
  'conflict',
  'compare',
  'error',
  'action',
  'assistant',
] as const
export type AiTaskKind = (typeof AI_TASKS)[number]
type TaskRoutes = Partial<Record<AiTaskKind, Partial<AiRoute>>>

export const AI_PRESETS = {
  gold: ['#805400', '#a32869', '#f4ce77', '#f2a7ce'],
  violet: ['#7139a6', '#3259a3', '#d3adff', '#91b9ff'],
  ocean: ['#215ca8', '#006878', '#8cbfff', '#82e2ee'],
  jade: ['#00654f', '#426c19', '#77dfca', '#b7e986'],
  coral: ['#884800', '#a23a47', '#ffd093', '#ffa6a8'],
} as const
export const AI_ICONS = ['sparkles', 'star', 'robot', 'wand', 'brain'] as const
export type AiIcon = (typeof AI_ICONS)[number]
// Keep the provider editor and imported provider profiles on the same adapter list.
// Antigravity uses the local CLI's login and model catalog exclusively.
export const AI_PROVIDER_AGENTS = {
  codex: 'Codex',
  claude: 'Claude Code',
  opencode: 'OpenCode',
  gemini: 'Gemini CLI',
  copilot: 'GitHub Copilot',
  cursor: 'Cursor Agent',
}
type ProviderAgent = keyof typeof AI_PROVIDER_AGENTS
const providerAgents = Object.keys(AI_PROVIDER_AGENTS) as ProviderAgent[]
export const AI_AGENTS = [...providerAgents, 'antigravity', 'deepseek', 'zcode', 'pi'] as const
export const supportsAiProvider = (id: string): id is ProviderAgent =>
  Object.hasOwn(AI_PROVIDER_AGENTS, id)
type AiColor = keyof typeof AI_PRESETS | 'custom'
export const AI_CONTEXT_DAYS = productPreferences.aiContextDays
export type AiPreferences = AiRoute & {
  assistantEnabled: boolean
  taskRoutes: TaskRoutes
  contextDays: number
  enabled: boolean
  aoraEnabled: boolean
  autoCommit: boolean
  statusBar: boolean
  color: AiColor
  icon: AiIcon
  customColor: string
  prompts: Record<'chat' | 'commit' | 'review' | 'conflict', string>
  providers: AiProvider[]
}

export const DEFAULT_AI: AiPreferences = {
  assistantEnabled: false,
  taskRoutes: {},
  enabled: false,
  aoraEnabled: true,
  contextDays: productPreferences.defaultAiContextDays,
  autoCommit: true,
  statusBar: false,
  agent: '',
  provider: '',
  model: '',
  effort: '',
  color: 'gold',
  icon: 'sparkles',
  customColor: '#d8a85a',
  prompts: { chat: '', commit: '', review: '', conflict: '' },
  providers: [],
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const string = (value: unknown, limit: number) =>
  typeof value === 'string' && value.length <= limit && !value.includes('\0') ? value : ''

export function validAiColor(value: string) {
  if (/^#[\da-f]{6}$/i.test(value)) return true
  return /^linear-gradient\(\s*(?:\d{1,3}deg\s*,\s*)?#[\da-f]{6}(?:\s+\d{1,3}%)?(?:\s*,\s*#[\da-f]{6}(?:\s+\d{1,3}%)?){1,4}\s*\)$/i.test(
    value,
  )
}

export function normalizeAi(value: unknown): AiPreferences {
  const raw = record(value)
  const taskRoutes: TaskRoutes = { ...record(raw.taskRoutes) }
  for (const task of AI_TASKS) {
    const entry = record(taskRoutes[task])
    delete taskRoutes[task]
    const route: Partial<AiRoute> = {}
    if (entry.agent !== undefined) {
      const agent = AI_AGENTS.find((id) => id === entry.agent)
      if (!agent) continue
      route.agent = agent
    }
    if (entry.model !== undefined) {
      const model = string(entry.model, 200)
      const provider = string(entry.provider, 80)
      if (model !== entry.model || (entry.provider && (!/^[\w-]+$/.test(provider) || !model)))
        continue
      route.model = model
      route.provider = provider
    }
    if (typeof entry.effort === 'string') route.effort = string(entry.effort, 64)
    if (Object.keys(route).length) taskRoutes[task] = route
  }
  const prompts = record(raw.prompts)
  const providers: AiProvider[] = []
  for (const candidate of Array.isArray(raw.providers) ? raw.providers.slice(0, 12) : []) {
    const item = record(candidate)
    const id = string(item.id, 80)
    if (!/^[\w-]+$/.test(id) || providers.some((provider) => provider.id === id)) continue
    const baseUrl = string(item.baseUrl, 2048)
    const agents = Array.isArray(item.agents)
      ? item.agents
          .filter(
            (agent): agent is ProviderAgent =>
              typeof agent === 'string' && supportsAiProvider(agent),
          )
          .slice(0, providerAgents.length)
      : []
    const legacyAgent =
      providerAgents.find((candidate) => candidate === item.agent) ?? agents[0] ?? ''
    const models = Array.isArray(item.models)
      ? item.models
          .map((model) => string(model, 200))
          .filter(Boolean)
          .slice(0, 40)
      : []
    providers.push({
      id,
      name: string(item.name, 80),
      agent: legacyAgent,
      agents: [...new Set([legacyAgent, ...agents].filter(Boolean))],
      baseUrl,
      models: [...new Set(models)],
    })
  }
  const customColor = string(raw.customColor, 250)
  const agent = AI_AGENTS.find((id) => id === raw.agent) ?? ''
  const internalReview = agent === 'codex' && !raw.provider && raw.model === 'codex-auto-review'
  return {
    ...raw,
    assistantEnabled: raw.assistantEnabled === true,
    taskRoutes,
    enabled: raw.enabled === true,
    aoraEnabled: raw.aoraEnabled !== false,
    contextDays: AI_CONTEXT_DAYS.find((days) => days === raw.contextDays) ?? DEFAULT_AI.contextDays,
    autoCommit: raw.autoCommit !== false,
    statusBar: raw.statusBar === true,
    agent,
    model: agent && !internalReview ? string(raw.model, 200) : '',
    provider: agent ? string(raw.provider, 80) : '',
    effort: agent && !internalReview ? string(raw.effort, 64) : '',
    icon: AI_ICONS.find((id) => id === raw.icon) ?? DEFAULT_AI.icon,
    color:
      raw.color === 'custom' || Object.hasOwn(AI_PRESETS, String(raw.color))
        ? (raw.color as AiColor)
        : 'gold',
    customColor: validAiColor(customColor) ? customColor : DEFAULT_AI.customColor,
    prompts: {
      chat: string(prompts.chat, 4096),
      commit: string(prompts.commit, 4096),
      review: string(prompts.review, 4096),
      conflict: string(prompts.conflict, 4096),
    },
    providers,
  }
}

export function aiRoute(settings: AiPreferences): AiRoute {
  const { agent, provider, model, effort } = settings
  return { agent, provider, model, effort }
}

export function taskRoute(settings: AiPreferences, task: AiTaskKind): AiRoute {
  const choice = settings.taskRoutes[task]
  if (!choice) return aiRoute(settings)
  const inheritModel = !choice.agent && choice.model === undefined
  return {
    agent: choice.agent ?? settings.agent,
    provider: inheritModel ? settings.provider : (choice.provider ?? ''),
    model: inheritModel ? settings.model : (choice.model ?? ''),
    effort: choice.effort ?? (inheritModel ? settings.effort : ''),
  }
}

export function aiGradient(settings: AiPreferences, dark: boolean) {
  if (settings.color === 'custom') return settings.customColor
  const colors = AI_PRESETS[settings.color]
  return `linear-gradient(135deg, ${colors[dark ? 2 : 0]}, ${colors[dark ? 3 : 1]})`
}

function luminance(color: string) {
  const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16) / 255)
  return channels.reduce(
    (sum, channel, index) =>
      sum +
      [0.2126, 0.7152, 0.0722][index] *
        (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4),
    0,
  )
}

export function accessibleAiGradient(
  settings: AiPreferences,
  background: string,
  dark: boolean,
  icon = false,
) {
  const gradient = aiGradient(settings, dark || icon)
  const minimum = icon ? 3 : 4.5
  if (!/^#[\da-f]{6}$/i.test(background)) return gradient
  const bg = luminance(background)
  const contrast = (color: string) => {
    const fg = luminance(color)
    return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)
  }
  const target = bg > 0.179 ? 0 : 255
  const adapted = gradient.replace(/#[\da-f]{6}/gi, (color) => {
    if (contrast(color) >= minimum) return color
    const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16))
    for (let step = 1; step <= 20; step++) {
      const next =
        '#' +
        channels
          .map((channel) =>
            Math.round(channel + ((target - channel) * step) / 20)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      if (contrast(next) >= minimum) return next
    }
    return target === 0 ? '#000000' : '#ffffff'
  })
  const stops = adapted.match(/#[\da-f]{6}/gi) ?? []
  for (let index = 1; index < stops.length; index++) {
    const from = [1, 3, 5].map((offset) => parseInt(stops[index - 1].slice(offset, offset + 2), 16))
    const to = [1, 3, 5].map((offset) => parseInt(stops[index].slice(offset, offset + 2), 16))
    for (let step = 1; step < 10; step++) {
      const sample =
        '#' +
        from
          .map((channel, channelIndex) =>
            Math.round(channel + ((to[channelIndex] - channel) * step) / 10)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      if (contrast(sample) < minimum) return stops[0] ?? adapted
    }
  }
  return adapted
}
