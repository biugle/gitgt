import defaults from './gitActionDefaults.json'
import type {
  GitAction,
  GitActionTriggerCondition,
  GitActionTriggerConfig,
  GitActions,
} from './ipc'

export const gitActionOperationEvent = 'gitgt:git-operation-completed'
export const defaultGitActionTriggerCondition = defaults
  .triggerConditions[0] as GitActionTriggerCondition

export function gitActionTriggerConditionMessageKey(condition: GitActionTriggerCondition): string {
  const name = condition
    .toLowerCase()
    .replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())
  return `git.actions.trigger.condition.${name}`
}

export function parseGitActionTriggerBranches(value: string): string[] {
  const branches: string[] = []
  let current = ''
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]
    if (character === '\\' && value[index + 1] === ';') {
      current += ';'
      index += 1
    } else if (character === ';' || character === '\n' || character === '\r') {
      branches.push(current.trim())
      current = ''
      if (character === '\r' && value[index + 1] === '\n') index += 1
    } else current += character
  }
  branches.push(current.trim())
  return [...new Set(branches.filter(Boolean))]
}

export function formatGitActionTriggerBranches(branches: string[]): string {
  return branches.map((branch) => branch.replace(/;/g, '\\;')).join('; ')
}

export type GitActionOperation = {
  id: string
  root: string
  condition: GitActionTriggerCondition
  branches: string[]
}

export function dispatchGitActionOperation(detail: GitActionOperation) {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(gitActionOperationEvent, { detail }))
}

/** Match project identity by the main worktree directory name, like Action environments. */
export async function gitActionProjectKey(root: string): Promise<string> {
  const name = root
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .at(-1)
    ?.toLowerCase()
  if (!name) throw new Error('Invalid Git Action project')
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name)),
  )
  return `name-${Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export function normalizeGitActionTrigger(value: unknown): GitActionTriggerConfig | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid Git Action trigger')
  const raw = value as Record<string, unknown>
  if (
    (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') ||
    (raw.autoRun !== undefined && typeof raw.autoRun !== 'boolean') ||
    (raw.conditions !== undefined && !Array.isArray(raw.conditions)) ||
    (raw.projects !== undefined && !Array.isArray(raw.projects)) ||
    (raw.branches !== undefined && !Array.isArray(raw.branches)) ||
    (raw.promptTimeoutSeconds !== undefined && typeof raw.promptTimeoutSeconds !== 'number')
  )
    throw new Error('Invalid Git Action trigger')
  const trigger: GitActionTriggerConfig = {
    enabled: raw.enabled === true,
    conditions:
      Array.isArray(raw.conditions) && raw.conditions.length
        ? (raw.conditions as GitActionTriggerCondition[])
        : [defaultGitActionTriggerCondition],
    projects: Array.isArray(raw.projects) ? (raw.projects as string[]) : [],
    branches: Array.isArray(raw.branches) ? (raw.branches as string[]) : [],
    promptTimeoutSeconds:
      typeof raw.promptTimeoutSeconds === 'number' ? raw.promptTimeoutSeconds : 10,
    autoRun: raw.autoRun === true,
  }
  if (!isValidGitActionTrigger(trigger)) throw new Error('Invalid Git Action trigger')
  return trigger
}

export function normalizeGitActions(value: GitActions): GitActions {
  return {
    ...value,
    actions: value.actions.map((action) => {
      const trigger = normalizeGitActionTrigger(action.trigger)
      return trigger ? { ...action, trigger } : action
    }),
  }
}

export type GitActionTriggerIssue =
  | 'conditionsLimit'
  | 'projectsLimit'
  | 'branchesLimit'
  | 'branchBytesLimit'
  | 'combinationsLimit'
  | 'invalidConditions'
  | 'invalidProjects'
  | 'invalidBranches'
  | 'invalidTimeout'
  | 'missingSelections'

export function gitActionTriggerSelectionCounts(value: GitActionTriggerConfig) {
  return {
    conditions: value.conditions.length,
    projects: value.projects.length,
    branches: value.branches.length,
    combinations: value.conditions.length * value.projects.length * value.branches.length,
    maxConditions: defaults.limits.triggerConditionsPerAction,
    maxProjects: defaults.limits.environmentProjects,
    maxBranches: defaults.limits.triggerBranches,
    maxCombinations: defaults.limits.triggerCombinations,
  }
}

function validTriggerBranch(branch: string): boolean {
  const maxBytes = defaults.limits.triggerBranchBytes
  return (
    branch.length > 0 &&
    new TextEncoder().encode(branch).length <= maxBytes &&
    branch === branch.trim() &&
    !Array.from(branch).some((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint <= 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f)
    }) &&
    !/[~^:?*]/.test(branch) &&
    !branch.includes('\\') &&
    !branch.includes('[')
  )
}

export function gitActionTriggerIssue(
  value: GitActionTriggerConfig,
): GitActionTriggerIssue | undefined {
  const limits = defaults.limits
  const conditions = defaults.triggerConditions as GitActionTriggerCondition[]
  const counts = gitActionTriggerSelectionCounts(value)
  const unique = (values: string[]) => new Set(values).size === values.length

  if (
    !Number.isInteger(value.promptTimeoutSeconds) ||
    value.promptTimeoutSeconds < limits.triggerPromptSecondsMin ||
    value.promptTimeoutSeconds > limits.triggerPromptSecondsMax
  )
    return 'invalidTimeout'
  if (counts.conditions > counts.maxConditions) return 'conditionsLimit'
  if (counts.projects > counts.maxProjects) return 'projectsLimit'
  if (counts.branches > counts.maxBranches) return 'branchesLimit'
  if (
    value.branches.some(
      (branch) => new TextEncoder().encode(branch).length > limits.triggerBranchBytes,
    )
  )
    return 'branchBytesLimit'
  if (counts.combinations > counts.maxCombinations) return 'combinationsLimit'
  if (
    !unique(value.conditions) ||
    value.conditions.some((condition) => !conditions.includes(condition))
  )
    return 'invalidConditions'
  if (
    !unique(value.projects) ||
    value.projects.some((project) => !/^name-[a-f0-9]{64}$/.test(project))
  )
    return 'invalidProjects'
  if (!unique(value.branches) || value.branches.some((branch) => !validTriggerBranch(branch)))
    return 'invalidBranches'
  if (
    value.enabled &&
    (value.conditions.length === 0 || value.projects.length === 0 || value.branches.length === 0)
  )
    return 'missingSelections'
  return undefined
}

export function isValidGitActionTrigger(value: GitActionTriggerConfig): boolean {
  return (
    typeof value.enabled === 'boolean' &&
    typeof value.autoRun === 'boolean' &&
    Array.isArray(value.conditions) &&
    Array.isArray(value.projects) &&
    Array.isArray(value.branches) &&
    value.conditions.every((condition) => typeof condition === 'string') &&
    value.projects.every((project) => typeof project === 'string') &&
    value.branches.every((branch) => typeof branch === 'string') &&
    gitActionTriggerIssue(value) === undefined
  )
}

export function gitActionConfigByteLength(
  actions: readonly GitAction[],
  showOutput: boolean,
): number {
  return new TextEncoder().encode(JSON.stringify({ actions, showOutput })).length
}

/** Return every action whose enabled trigger claims an already-used project/condition/branch. */
export function findGitActionTriggerConflicts(actions: readonly GitAction[]): Set<string> {
  const owners = new Map<string, string>()
  const conflicts = new Set<string>()
  for (const action of actions) {
    const trigger = action.trigger
    if (!trigger?.enabled) continue
    for (const project of trigger.projects) {
      for (const condition of trigger.conditions) {
        for (const branch of trigger.branches) {
          const key = JSON.stringify([project, condition, branch])
          const owner = owners.get(key)
          if (owner) {
            conflicts.add(owner)
            conflicts.add(action.id)
          } else owners.set(key, action.id)
        }
      }
    }
  }
  return conflicts
}

export function matchingGitActionBranches(
  action: GitAction,
  projectKey: string,
  operation: GitActionOperation,
): string[] {
  const trigger = action.trigger
  if (
    !trigger?.enabled ||
    !trigger.conditions.includes(operation.condition) ||
    !trigger.projects.includes(projectKey)
  )
    return []
  return operation.branches.filter((branch) => trigger.branches.includes(branch))
}
