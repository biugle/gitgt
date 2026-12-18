import { describe, expect, it } from 'vitest'
import {
  gitActionConfigByteLength,
  gitActionTriggerIssue,
  gitActionTriggerSelectionCounts,
  findGitActionTriggerConflicts,
  formatGitActionTriggerBranches,
  gitActionTriggerConditionMessageKey,
  matchingGitActionBranches,
  normalizeGitActionTrigger,
  normalizeGitActions,
  parseGitActionTriggerBranches,
} from './gitActionTriggers'
import type { GitAction, GitActionTriggerConfig } from './ipc'

const projectA = `name-${'a'.repeat(64)}`
const projectB = `name-${'b'.repeat(64)}`

function action(
  id: string,
  project: string,
  branch: string,
  condition: GitActionTriggerConfig['conditions'][number] = 'PUSH',
  enabled = true,
): GitAction {
  return {
    id,
    name: id,
    command: 'echo action',
    trigger: {
      enabled,
      conditions: [condition],
      projects: [project],
      branches: [branch],
      promptTimeoutSeconds: 10,
      autoRun: false,
    },
  }
}

describe('Git Action triggers', () => {
  it('defaults legacy and empty condition lists to PUSH', () => {
    expect(
      normalizeGitActionTrigger({
        enabled: true,
        conditions: [],
        projects: [projectA],
        branches: ['main'],
        promptTimeoutSeconds: 10,
        autoRun: false,
      })?.conditions,
    ).toEqual(['PUSH'])

    const actions = normalizeGitActions({
      revision: 'r1',
      showOutput: false,
      actions: [
        {
          ...action('deploy', projectA, 'main'),
          trigger: { ...action('deploy', projectA, 'main').trigger!, conditions: [] },
        },
      ],
    })
    expect(actions.actions[0].trigger?.conditions).toEqual(['PUSH'])
  })

  it('parses semicolon-separated branch names and preserves escaped semicolons', () => {
    const branches = parseGitActionTriggerBranches('main; release/1;; fix\\;special; main')
    expect(branches).toEqual(['main', 'release/1', 'fix;special'])
    expect(formatGitActionTriggerBranches(branches)).toBe('main; release/1; fix\\;special')
  })

  it('matches a typed branch only for its selected project and operation', () => {
    const configured = action('deploy', projectA, 'main')
    configured.trigger!.branches.push('release/1')
    const operation = {
      id: 'operation-1',
      root: '/repo-a',
      condition: 'PUSH' as const,
      branches: ['release/1', 'feature/other'],
    }

    expect(matchingGitActionBranches(configured, projectA, operation)).toEqual(['release/1'])
    expect(matchingGitActionBranches(configured, projectB, operation)).toEqual([])
    expect(
      matchingGitActionBranches(configured, projectA, { ...operation, condition: 'FETCH' }),
    ).toEqual([])
  })

  it('supports all trigger events, localizes their labels and caps each Action at three', () => {
    const events = [
      'PUSH',
      'PULL',
      'FETCH',
      'COMMIT',
      'CHECKOUT',
      'STASH',
      'CHERRY_PICK',
      'ADD_TAG',
    ] as const
    for (const condition of events) {
      const configured = action('event', projectA, 'main', condition)
      expect(
        matchingGitActionBranches(configured, projectA, {
          id: `operation-${condition}`,
          root: '/repo-a',
          condition,
          branches: ['main'],
        }),
      ).toEqual(['main'])
    }
    expect(gitActionTriggerConditionMessageKey('CHERRY_PICK')).toBe(
      'git.actions.trigger.condition.cherryPick',
    )
    expect(gitActionTriggerConditionMessageKey('ADD_TAG')).toBe(
      'git.actions.trigger.condition.addTag',
    )

    const trigger = action('many-events', projectA, 'main').trigger!
    trigger.conditions = ['COMMIT', 'CHECKOUT', 'CHERRY_PICK']
    expect(gitActionTriggerIssue(trigger)).toBeUndefined()
    expect(gitActionTriggerSelectionCounts(trigger).maxConditions).toBe(3)
    trigger.conditions.push('ADD_TAG')
    expect(gitActionTriggerIssue(trigger)).toBe('conditionsLimit')
  })

  it('allows separate triggers unless project, condition and branch all overlap', () => {
    const actions = [
      action('first', projectA, 'main'),
      action('same-target', projectA, 'main'),
      action('other-branch', projectA, 'release/1'),
      action('other-project', projectB, 'main'),
      action('disabled', projectA, 'main', 'PUSH', false),
    ]

    expect([...findGitActionTriggerConflicts(actions)].sort()).toEqual(['first', 'same-target'])
  })

  it('reports branch and combination limits before save', () => {
    const configured = action('many', projectA, 'branch-0')
    const trigger = configured.trigger!
    trigger.branches = Array.from({ length: 257 }, (_, index) => `branch-${index}`)
    expect(gitActionTriggerIssue(trigger)).toBe('branchesLimit')

    trigger.branches = Array.from({ length: 28 }, (_, index) => `branch-${index}`)
    trigger.projects = Array.from(
      { length: 100 },
      (_, index) => `name-${index.toString(16).padStart(64, '0')}`,
    )
    trigger.conditions = ['PUSH', 'PULL', 'FETCH']
    expect(gitActionTriggerSelectionCounts(trigger).combinations).toBe(8400)
    expect(gitActionTriggerIssue(trigger)).toBe('combinationsLimit')
  })

  it('counts the serialized native Actions document in UTF-8 bytes', () => {
    const configured = action('deploy', projectA, 'main')
    expect(gitActionConfigByteLength([configured], true)).toBe(
      new TextEncoder().encode(JSON.stringify({ actions: [configured], showOutput: true })).length,
    )
    expect(gitActionConfigByteLength([{ ...configured, name: '部署测试' }], true)).toBeGreaterThan(
      gitActionConfigByteLength([configured], true),
    )
  })
})
