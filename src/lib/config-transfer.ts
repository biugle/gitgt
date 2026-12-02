import rules from '../shared/git-config-preferences.json'
import {
  identifier as productIdentifier,
  preferences as productPreferences,
} from '../../app.config.json'
import { normalizePreferences, type Preferences } from './settings'
import { readLimitedJson } from '../shared/http'

const FORMAT = 'gitgt.preferences'
export const MAX_SETTINGS_BYTES = productPreferences.maxBytes
export function exportDocument(
  preferences: Preferences,
  gitPreferences?: Record<string, string>,
): Record<string, unknown> {
  return {
    format: FORMAT,
    product: productIdentifier,
    exportedAt: new Date().toISOString(),
    preferences,
    ...(gitPreferences ? { gitPreferences: importGitPreferences({ gitPreferences }) } : {}),
  }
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
  for (const [key, value] of Object.entries(raw)) {
    const rule = (rules as Record<string, string[] | { min: number; max: number }>)[key]
    if (
      !rule ||
      typeof value !== 'string' ||
      !(Array.isArray(rule)
        ? rule.includes(value)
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
