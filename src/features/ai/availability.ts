import type { AgentInfo } from './api'
import type { AiPreferences } from './preferences'

let agents: AgentInfo[] = []
const agentListeners = new Set<() => void>()
export const detectedAgents = () => agents
export function subscribeAgents(listener: () => void) {
  agentListeners.add(listener)
  return () => {
    agentListeners.delete(listener)
  }
}
export function publishAgents(result: AgentInfo[]) {
  agents = result
  for (const listener of agentListeners) listener()
  return result
}
export function isAiAvailable(settings: AiPreferences, catalog: readonly AgentInfo[]) {
  return (
    settings.enabled &&
    catalog.some((agent) => agent.id === settings.agent && agent.installed && agent.supported)
  )
}
