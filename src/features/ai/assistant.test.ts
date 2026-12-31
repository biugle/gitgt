import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import AssistantPanel from './AssistantPanel'
import { afterEach, expect, it, vi } from 'vitest'
import { api, type GitStatus } from '../git/lib/ipc'
import { useGit } from '../git/store/git'
import { useSettings } from '../git/store/settings'
import { useWorkspace } from '../git/store/workspace'
import { aiApi } from './api'
import { executeAssistant } from './assistant'
import { label, parsePlan } from './assistant-plan'
import { aiForegroundActive } from './entry'
import { normalizeAi } from './preferences'

const root = '/assistant'
const previous = useSettings.getState().ai
const workspace = useWorkspace.getState()
afterEach(() => {
  vi.restoreAllMocks()
  useSettings.setState({ ai: previous })
  useWorkspace.setState(workspace)
  expect(aiForegroundActive(root)).toBe(false)
})

it('rejects the entire plan for unrecognized operations, extra authority, ambiguous targets or excessive input', () => {
  const stage = { action: 'stage', paths: ['src/a.ts'] }
  expect(parsePlan(JSON.stringify({ steps: [stage] }))).toEqual([stage])
  for (const invalid of [
    { action: 'push', force: true },
    { action: 'commit', bypass: true },
    { action: 'reset' },
    { action: 'run', command: 'git status' },
    { action: 'stageAll', paths: ['one'] },
    { action: 'stage', paths: [] },
    { action: '__proto__' },
    { action: 'constructor' },
    { action: 'stage', paths: ['one', 'one'] },
    { action: 'checkout', branch: '--detach' },
    { action: 'checkout', branch: 'a..b' },
    { action: 'locateCommit', sha: 'HEAD' },
    ...['../secret', '/absolute', 'a/../b', 'a/.git/config', 'C:\\path', 'x\nz', 'x\u202ey'].map(
      (path) => ({ action: 'stage', paths: [path] }),
    ),
  ]) {
    expect(() => parsePlan(JSON.stringify({ steps: [stage, invalid] }))).toThrow()
  }
  for (const steps of [[], Array(7).fill(stage), [{ action: 'commit' }, stage]])
    expect(() => parsePlan(JSON.stringify({ steps }))).toThrow()
})
const file = { status: 'M', path: 'file' }
const status: GitStatus = {
  branch: 'main',
  head: 'a'.repeat(40),
  isRepo: true,
  changes: [file],
  staged: [],
  untracked: [],
  ahead: 0,
  behind: 0,
  conflicts: [],
  operation: null,
  pendingMessage: '',
  error: null,
}
function setup(actions: string[], risk = 'RiskLevel: 1') {
  useSettings.setState({
    ai: normalizeAi({
      enabled: true,
      agent: 'codex',
      assistantEnabled: true,
      taskRoutes: {
        assistant: { agent: 'claude', model: 'planner' },
        commitDraft: { agent: 'codex', model: 'light' },
        risk: { agent: 'codex', model: 'deep', effort: 'high' },
      },
    }),
  })
  useWorkspace.setState({ activeRootId: root })
  const current = { ...status }
  const controller = new AbortController()
  const navigation = { open: vi.fn(), integrate: vi.fn(), branch: vi.fn() }
  const ui = {
    plan: vi.fn(),
    start: vi.fn(),
    result: vi.fn(),
    approve: vi.fn(async (_title: string, _details: string) => {}),
  }
  const plan = JSON.stringify({ steps: actions.map((action) => ({ action })) })
  vi.spyOn(api, 'gitStatus').mockImplementation(async () => ({ ...current }))
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue()
  vi.spyOn(aiApi, 'cancel').mockResolvedValue()
  const context = vi
    .spyOn(aiApi, 'context')
    .mockResolvedValue({ fingerprint: 'first', estimatedTokens: 4, large: false, truncated: false })
  const run = vi.spyOn(aiApi, 'run').mockImplementation(async (request) => ({
    text: request.task === 'assistant' ? plan : request.task === 'risk' ? risk : 'fix: subject',
    recovered: false,
  }))
  const stage = vi.spyOn(useGit.getState(), 'stage').mockImplementation(async () => {
    current.staged = [file]
    current.changes = []
    return true
  })
  const execute = () => executeAssistant(root, 'request', navigation, controller.signal, ui)
  return { controller, execute, ui, run, navigation, current, stage, context }
}
it('sends no history, waits for approval, checks the fresh index, uses separate task models and only opens commit', async () => {
  const { ui, run, stage, execute, navigation } = setup(['stageAll', 'risk', 'draft', 'commit'])
  ui.approve.mockImplementation(async (_, details) => {
    expect(stage).not.toHaveBeenCalled()
    expect(details).toContain(root)
    expect(details).toContain('main')
    expect(details).toContain('file')
  })
  await execute()
  expect(ui.approve).toHaveBeenCalledTimes(1)
  expect(stage).toHaveBeenCalledWith(root, ['file'], [file])
  expect(
    run.mock.calls.map(([r]) => [r.task, r.route.model, r.conversation, r.carryHistory]),
  ).toEqual([
    ['assistant', 'planner', false, false],
    ['risk', 'deep', false, false],
    ['commitDraft', 'light', false, false],
  ])
  expect(navigation.open).toHaveBeenCalledWith('commit')
  expect(ui.result).toHaveBeenCalledWith(2, 'fix: subject')
})
it.each(['stageAll', 'unstageAll'])(
  'confirms and rechecks the exact rows for %s',
  async (action) => {
    const { ui, execute, current, stage } = setup([action])
    const unstage = vi.spyOn(useGit.getState(), 'unstage').mockResolvedValue(true)
    const rows = [
      { path: 'new.ts', status: 'R', originalPath: 'old.ts' },
      { path: 'copy.ts', status: 'C', originalPath: 'base.ts' },
    ]
    if (action === 'stageAll') current.changes = rows
    else current.staged = rows
    await execute()
    const details = ui.approve.mock.calls[0][1]
    expect(details).toContain('old.ts → new.ts')
    expect(details).toContain('base.ts → copy.ts')
    expect(action === 'stageAll' ? stage : unstage).toHaveBeenCalledWith(
      root,
      ['new.ts', 'copy.ts'],
      rows,
    )
  },
)

it.each(['cancel', 'away and back', 'disabled', 'branch', 'paths', 'contents', 'type', 'origin'])(
  'stops before a write after %s',
  async (reason) => {
    const { ui, stage, current, controller, execute, context, run } = setup(['stageAll', 'draft'])
    if (reason === 'origin') current.changes = [{ ...file, status: 'R', originalPath: 'first' }]
    ui.approve.mockImplementation(async () => {
      if (reason === 'cancel') controller.abort()
      if (reason === 'away and back') {
        useWorkspace.getState().setActiveRoot('/other')
        useWorkspace.getState().setActiveRoot(root)
      }
      if (reason === 'disabled') useSettings.setState({ ai: normalizeAi({}) })
      if (reason === 'branch') current.branch = 'other'
      if (reason === 'paths') current.changes = [{ ...file, path: 'another' }]
      if (reason === 'type') current.changes = [{ ...file, status: 'D' }]
      if (reason === 'origin') current.changes = [{ ...file, status: 'R', originalPath: 'other' }]
      if (reason === 'contents')
        context.mockResolvedValue({
          fingerprint: 'edited',
          estimatedTokens: 4,
          large: false,
          truncated: false,
        })
    })
    await expect(execute()).rejects.toBeDefined()
    expect(stage).not.toHaveBeenCalled()
    expect(run).toHaveBeenCalledTimes(1)
  },
)
it.each([
  'RiskLevel: 4',
  'RiskLevel: 2\nRiskLabel: 5',
  'RiskLevel: 2\nRisk: CRITICAL',
  'unknown',
  '\x60\x60\x60\nRiskLevel: 1\n\x60\x60\x60',
])('stops after an unsafe or missing risk rating %s', async (risk) => {
  const { execute, ui, stage, run, navigation } = setup(['stageAll', 'risk', 'draft', 'push'], risk)
  await expect(execute()).rejects.toThrow()
  expect(stage).toHaveBeenCalledTimes(1)
  expect(ui.result).toHaveBeenCalledWith(1, risk)
  expect(run).toHaveBeenCalledTimes(2)
  expect(navigation.open).not.toHaveBeenCalled()
})
it('propagates failed Git writes and never continues', async () => {
  const { execute, stage, run } = setup(['stageAll', 'risk', 'draft'])
  stage.mockResolvedValue(false)
  await expect(execute()).rejects.toThrow()
  expect(run).toHaveBeenCalledTimes(1)
})
it('keeps repository reads local after planning and does nothing while disabled', async () => {
  const { execute, ui, stage, run } = setup(['status', 'push'])
  await execute()
  expect(run).toHaveBeenCalledTimes(1)
  expect(ui.approve).not.toHaveBeenCalled()
  expect(stage).not.toHaveBeenCalled()
  useSettings.setState({ ai: normalizeAi({ enabled: true, agent: 'codex' }) })
  await expect(execute()).rejects.toThrow()
  expect(run).toHaveBeenCalledTimes(1)
})

it.each([
  ['staged', 38, 38],
  ['staged', 500, 38],
  ['status', 500, 37],
] as const)('formats only visible %s rows out of %i files', async (action, size, visible) => {
  const { execute, ui, current } = setup([action])
  const read = vi.fn((i: number) => 'file-' + i)
  current.staged = Array.from({ length: size }, (_, i) => ({
    status: 'M',
    get path() {
      return read(i)
    },
  }))
  await execute()
  const lines = String(ui.result.mock.calls[0][1]).split('\n')
  expect(lines[39 - visible]).toContain('(' + size + ')')
  expect(lines[39]).toBe('M file-' + (visible - 1))
  expect(lines[40]).toBe(size > visible ? label('仅显示部分结果') : undefined)
  expect(read).toHaveBeenCalledTimes(visible)
})

it('cancels an unconfirmed plan when the panel closes and never treats model text as approval', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { stage, navigation, run } = setup(['stageAll', 'commit'])
  const container = document.createElement('div')
  document.body.append(container)
  const renderer = createRoot(container)
  try {
    await act(async () => renderer.render(createElement(AssistantPanel, { root, navigation })))
    const textarea = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        textarea,
        'stage all',
      )
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => container.querySelector<HTMLButtonElement>('.button.primary')!.click())
    expect(run).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.ai-decision')?.textContent).toContain('file')
    expect(stage).not.toHaveBeenCalled()
    await act(async () => renderer.render(null))
    expect(stage).not.toHaveBeenCalled()
    expect(navigation.open).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})
it('does not continue on a low risk grade if the submitted evidence was partial', async () => {
  const { context, ui, navigation, current, run, controller } = setup(['risk', 'commit'])
  current.staged = [file]
  context.mockImplementation(async (_root, scope) => ({
    fingerprint: 'first',
    estimatedTokens: 4,
    large: scope.kind === 'staged',
    truncated: false,
  }))
  await expect(
    executeAssistant(root, 'check', navigation, controller.signal, {
      ...ui,
      approve: async () => 'summary' as const,
    }),
  ).rejects.toThrow()
  expect(run.mock.calls.at(-1)?.[0]).toMatchObject({ task: 'risk', full: false })
  expect(navigation.open).not.toHaveBeenCalled()
})
