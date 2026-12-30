import rules from '../shared/git-config-preferences.json'
import {
  identifier as productIdentifier,
  preferences as productPreferences,
} from '../../app.config.json'
import { normalizePreferences, type Preferences } from './settings'
import { readLimitedJson } from '../shared/http'
import { normalizeWorkspace, WORKSPACE_LIMITS } from './workspace'
import actionDefaults from '../features/git/lib/gitActionDefaults.json'
import type { GitActionTitleColor, GitActionTriggerConfig } from '../features/git/lib/ipc'
import {
  gitActionConfigByteLength,
  findGitActionTriggerConflicts,
  normalizeGitActionTrigger,
} from '../features/git/lib/gitActionTriggers'

export type PortableAction = {
  id: string
  name: string
  command: string
  titleColor?: GitActionTitleColor
  showOutput?: boolean
  trigger?: GitActionTriggerConfig
}
export const PORTABLE_ACTIONS_ADVANCED_VERSION = 1
export type PortableActions = {
  platform: string
  actions: PortableAction[]
  showOutput?: boolean
  advancedSettingsVersion?: number
}
type PortableActionEnvironmentVariable = { name: string; value: string }
type PortableActionEnvironmentProject = {
  projectKey: string
  variables: PortableActionEnvironmentVariable[]
}
export type PortableActionEnvironments = {
  global: PortableActionEnvironmentVariable[]
  projects: PortableActionEnvironmentProject[]
}
type PortableActionEnvironmentProjectRevision = { projectKey: string; revision: string }
export type PortableActionEnvironmentRevisions = {
  globalRevision: string
  projects: PortableActionEnvironmentProjectRevision[]
}
// Local repositories, filesystem choices and credentials never travel with a preference export.
const localFields = new Set([
  'workspace',
  'gitRepositoryViews',
  'defaultCloneDirectory',
  'configBackupFolder',
  'configBackupLastAt',
  'lastUpdateCheckAt',
  'customCommand',
  'customArgs',
])
function portableFields(raw: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const copy = (value: unknown, level: number): unknown => {
    if (!value || typeof value !== 'object') return value
    if (level > 32) throw new Error('Settings nesting is too deep')
    return Array.isArray(value)
      ? value.map((item) => copy(item, level + 1))
      : portableFields(value as Record<string, unknown>, level)
  }
  return Object.fromEntries(
    Object.entries(raw)
      .filter(
        ([key]) =>
          !localFields.has(key) &&
          !/(?:password|credential|secret|token|apikey|privatekey|signingkey|path|directory|folder)$/i.test(
            key,
          ),
      )
      .map(([key, value]) => [key, copy(value, depth + 1)]),
  )
}
export function mergeImportedPreferences(document: unknown, current: Preferences): Preferences {
  const imported = importDocument(document)
  const raw = document as Record<string, unknown>
  const payload = ('format' in raw ? raw.preferences : raw) as Record<string, unknown>
  const next = normalizePreferences({
    ...current,
    ...portableFields(payload),
    ...('theme' in payload && !('appearance' in payload)
      ? { appearance: imported.appearance }
      : {}),
  })
  const workspace = normalizeWorkspace(current.workspace)
  const groupPayload = Array.isArray(raw.groups)
    ? raw.groups
    : payload.workspace && typeof payload.workspace === 'object'
      ? (payload.workspace as { groups?: unknown }).groups
      : undefined
  if (Array.isArray(groupPayload) && groupPayload.length > WORKSPACE_LIMITS.groups)
    throw new Error('Too many repository groups')
  const importedGroups = Array.isArray(groupPayload)
    ? normalizeWorkspace({ groups: groupPayload }).groups
    : []
  const groups = [...workspace.groups]
  for (const group of importedGroups) {
    const index = groups.findIndex((item) => item.id === group.id)
    if (index >= 0) {
      groups[index] = group
    } else groups.push(group)
  }
  if (groups.length > WORKSPACE_LIMITS.groups) throw new Error('Too many repository groups')
  const importedIds = new Set(importedGroups.map((group) => group.id))
  next.workspace = {
    ...workspace,
    groups: [
      ...importedGroups.map((group) => groups.find((item) => item.id === group.id)!),
      ...groups.filter((group) => !importedIds.has(group.id)),
    ],
  }
  if (!next.configBackupFolder) next.configBackupEnabled = false
  // Validate the complete document even when no actions are installed on this system.
  importActions(document)
  importActionEnvironments(document)
  return { ...next, schemaVersion: Math.max(next.schemaVersion, imported.schemaVersion) }
}
export function importActions(value: unknown): PortableActions | undefined {
  if (!value || typeof value !== 'object' || !('actions' in value)) return undefined
  const raw = (value as { actions: unknown }).actions
  if (!raw || typeof raw !== 'object') throw new Error('Invalid Actions')
  const { platform, actions, showOutput, advancedSettingsVersion } = raw as PortableActions
  if (
    typeof platform !== 'string' ||
    !['macos', 'windows', 'linux'].includes(platform) ||
    !Array.isArray(actions) ||
    (showOutput !== undefined && typeof showOutput !== 'boolean') ||
    (advancedSettingsVersion !== undefined &&
      advancedSettingsVersion !== PORTABLE_ACTIONS_ADVANCED_VERSION)
  )
    throw new Error('Invalid Actions platform')
  const limits = actionDefaults.limits,
    ids = new Set<string>()
  if (actions.length > limits.actions) throw new Error('Too many Actions')
  const normalizedActions: PortableActions['actions'] = []
  for (const action of actions) {
    const trigger = normalizeGitActionTrigger(action?.trigger)
    if (
      !action ||
      typeof action.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(action.id) ||
      ids.has(action.id) ||
      typeof action.name !== 'string' ||
      !action.name.trim() ||
      new TextEncoder().encode(action.name).length > limits.nameBytes ||
      typeof action.command !== 'string' ||
      !action.command.trim() ||
      action.command.includes('\0') ||
      new TextEncoder().encode(action.command).length > limits.commandBytes ||
      (action.showOutput !== undefined && typeof action.showOutput !== 'boolean') ||
      (action.titleColor !== undefined &&
        !['default', 'accent', 'success', 'warning', 'danger'].includes(action.titleColor))
    )
      throw new Error('Invalid Action')
    ids.add(action.id)
    normalizedActions.push({
      id: action.id,
      name: action.name,
      command: action.command,
      ...(action.titleColor ? { titleColor: action.titleColor } : {}),
      ...(action.showOutput !== undefined ? { showOutput: action.showOutput } : {}),
      ...(trigger ? { trigger } : {}),
    })
  }
  if (findGitActionTriggerConflicts(normalizedActions).size)
    throw new Error('Conflicting Action triggers')
  if (gitActionConfigByteLength(normalizedActions, showOutput ?? false) > limits.configBytes)
    throw new Error('Actions configuration is too large')
  return {
    platform,
    actions: normalizedActions,
    ...(showOutput !== undefined ? { showOutput } : {}),
    ...(advancedSettingsVersion !== undefined ? { advancedSettingsVersion } : {}),
  }
}

function importEnvironmentVariables(value: unknown): PortableActionEnvironmentVariable[] {
  if (!Array.isArray(value) || value.length > actionDefaults.limits.environmentVariables)
    throw new Error('Invalid Action environment variables')
  const names = new Set<string>()
  return value.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.name !== 'string' ||
      !/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.name) ||
      new TextEncoder().encode(item.name).length > actionDefaults.limits.environmentNameBytes ||
      typeof item.value !== 'string' ||
      new TextEncoder().encode(item.value).length > actionDefaults.limits.environmentValueBytes ||
      item.value.includes('\0') ||
      item.name.toLowerCase() === 'gitgt_task_script' ||
      names.has(item.name.toLowerCase())
    )
      throw new Error('Invalid Action environment variable')
    names.add(item.name.toLowerCase())
    return { name: item.name, value: item.value }
  })
}
export function importActionEnvironments(value: unknown): PortableActionEnvironments | undefined {
  if (!value || typeof value !== 'object' || !('actionEnvironments' in value)) return undefined
  const raw = (value as { actionEnvironments: unknown }).actionEnvironments
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Invalid Action environment settings')
  const source = raw as { global?: unknown; projects?: unknown }
  if (
    !Array.isArray(source.projects) ||
    source.projects.length > actionDefaults.limits.environmentProjects
  )
    throw new Error('Too many project Action environment settings')
  const global = importEnvironmentVariables(source.global)
  const keys = new Set<string>()
  const projects = source.projects.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.projectKey !== 'string' ||
      !/^(?:name-)?[a-f0-9]{64}$/.test(item.projectKey) ||
      keys.has(item.projectKey)
    )
      throw new Error('Invalid project Action environment settings')
    keys.add(item.projectKey)
    const variables = importEnvironmentVariables(item.variables)
    for (const variable of variables) {
      const globalMatch = global.find(
        (candidate) => candidate.name.toLowerCase() === variable.name.toLowerCase(),
      )
      if (globalMatch && globalMatch.name !== variable.name)
        throw new Error('Action environment names must match across scopes')
    }
    return { projectKey: item.projectKey, variables }
  })
  return { global, projects }
}

const FORMAT = 'gitgt.preferences'
export const MAX_SETTINGS_BYTES = productPreferences.maxBytes
export function exportDocument(
  preferences: Preferences,
  gitPreferences?: Record<string, string>,
  actions?: PortableActions,
  actionEnvironments?: PortableActionEnvironments,
): Record<string, unknown> {
  const document = {
    format: FORMAT,
    product: productIdentifier,
    exportedAt: new Date().toISOString(),
    preferences: portableFields(preferences),
    groups: normalizeWorkspace(preferences.workspace).groups,
    ...(gitPreferences ? { gitPreferences: importGitPreferences({ gitPreferences }) } : {}),
    ...(actions ? { actions: importActions({ actions }) } : {}),
    ...(actionEnvironments
      ? { actionEnvironments: importActionEnvironments({ actionEnvironments }) }
      : {}),
  }
  if (new TextEncoder().encode(JSON.stringify(document)).length > MAX_SETTINGS_BYTES)
    throw new Error('Settings file is too large')
  return document
}
export function importDocument(value: unknown): Preferences {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Settings must be a JSON object')
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_SETTINGS_BYTES)
    throw new Error('Settings file is too large')
  const document = value as Record<string, unknown>
  if (
    'format' in document &&
    document.format !== FORMAT &&
    document.format !== 'appbox.preferences'
  )
    throw new Error('Unsupported settings format')
  const preferences = 'format' in document ? document.preferences : document
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences))
    throw new Error('Invalid settings payload')
  return normalizePreferences(preferences)
}
export async function readJson(response: Response): Promise<unknown> {
  return readLimitedJson(response, MAX_SETTINGS_BYTES)
}
export function settingsUrl(value: string): string {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error('Use a credential-free HTTPS URL')
  return url.href
}

export function importGitPreferences(document: unknown): Record<string, string> | undefined {
  if (!document || typeof document !== 'object' || !('gitPreferences' in document)) return undefined
  const raw = (document as { gitPreferences: unknown }).gitPreferences
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Invalid Git preferences')
  const result: Record<string, string> = {}
  if (Object.keys(raw).length > Object.keys(rules).length + 400)
    throw new Error('Too many Git preferences')
  for (const [key, value] of Object.entries(raw)) {
    const rule = (rules as Record<string, string[] | { min: number; max: number; text?: boolean }>)[
      key
    ]
    if (typeof value === 'string' && portableGitEntry(key, value)) {
      result[key] = value
      continue
    }
    if (
      !rule ||
      typeof value !== 'string' ||
      !(Array.isArray(rule)
        ? rule.includes(value)
        : rule.text
          ? new TextEncoder().encode(value).length <= rule.max && !/[\x00-\x1f\x7f]/.test(value)
          : /^\d+$/.test(value) &&
            String(Number(value)) === value &&
            Number(value) >= rule.min &&
            Number(value) <= rule.max)
    )
      throw new Error('Unsupported Git preference')
    result[key] = value
  }
  return result
}

function portableGitEntry(key: string, value: string) {
  if (new TextEncoder().encode(value).length > 4096 || /[\x00-\x1f\x7f]/.test(value)) return false
  if (/^alias\.[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/.test(key))
    return (
      Boolean(value.trim()) &&
      !value.trimStart().startsWith('!') &&
      !/(?:^|\s)(?:[A-Za-z]:[\\/]|\/|~\/)/.test(value) &&
      !/:\/\/[^/]*@/.test(value)
    )
  if (!key.startsWith('url.') || !key.endsWith('.insteadof')) return false
  const valid = (text: string) => {
    try {
      const url = new URL(text)
      return (
        ['https:', 'http:', 'git:', 'ssh:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash
      )
    } catch {
      return false
    }
  }
  return key.length <= 1024 && valid(key.slice(4, -10)) && valid(value)
}
