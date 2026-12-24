import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api, type GitAction, type GitActions } from '../lib/ipc'
import { gitActionProjectKey, gitActionTriggerConditionMessageKey } from '../lib/gitActionTriggers'
import { applyLocale, t } from '../i18n'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { useSettings } from '../store/settings'
import { flushAiBehaviors, takeAiTask, useAiActionDraft, type AiActionDraft } from '../../ai/entry'
import { aiApi } from '../../ai/api'
import { discoverAgents } from '../../ai/models'
import { GitActionsDialog } from './GitActionsDialog'

it('expands saved trigger settings and keeps manual output and branch controls clear', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })

  const projectRoot = '/demo/repo'
  const projectKey = await gitActionProjectKey(projectRoot)
  const secondProjectRoot = '/demo/other'
  const secondProjectKey = await gitActionProjectKey(secondProjectRoot)
  const configured: GitAction = {
    id: 'deploy',
    name: 'Deploy',
    command: 'echo deploy',
    showOutput: false,
    trigger: {
      enabled: true,
      conditions: ['PUSH'],
      projects: [projectKey],
      branches: ['main'],
      promptTimeoutSeconds: 10,
      autoRun: false,
    },
  }
  const config: GitActions = { revision: 'r1', actions: [configured], showOutput: true }
  const save = vi.spyOn(api, 'gitSaveActions').mockImplementation(async (actions, showOutput) => ({
    revision: 'r2',
    actions,
    showOutput,
  }))
  const onSaved = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)

  try {
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root={`${projectRoot}/.git-worktree`}
          projectRoot={projectRoot}
          projects={[
            { root: projectRoot, name: 'repo' },
            { root: secondProjectRoot, name: 'other' },
          ]}
          config={config}
          initial="deploy"
          onSaved={onSaved}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )

    const advancedToggle = [
      ...host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'),
    ].find((button) => button.textContent?.includes(t('git.actions.advanced')))!
    expect(advancedToggle.getAttribute('aria-expanded')).toBe('true')
    const advanced = host.querySelector('section')!
    const outputName = t('git.actions.showOutput')
    expect(advanced.textContent).toContain(outputName)
    expect(advanced.textContent).not.toMatch(/global/i)
    expect(
      advanced.querySelector<HTMLElement>('[data-git-action-output-status]')?.textContent,
    ).toBe(t('git.actions.trigger.outputHidden'))
    expect(
      advanced.querySelectorAll(`button[role="switch"][aria-label="${outputName}"]`),
    ).toHaveLength(1)
    expect(host.querySelectorAll(`button[role="switch"][aria-label="${outputName}"]`)).toHaveLength(
      2,
    )
    await act(async () =>
      advanced.querySelector<HTMLButtonElement>(`button[aria-label="${outputName}"]`)!.click(),
    )
    expect(
      advanced.querySelector<HTMLElement>('[data-git-action-output-status]')?.textContent,
    ).toBe(t('git.actions.trigger.outputShown'))
    expect(advanced.textContent).not.toMatch(/global/i)

    const branchInput = advanced.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.actions.trigger.branches')}"]`,
    )!
    expect(branchInput.value).toBe('main')

    const targetFields = advanced.querySelector<HTMLElement>('[data-git-action-trigger-targets]')!
    const projectPicker = advanced.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.actions.trigger.projects')}"]`,
    )!
    const branchCount = targetFields.querySelector<HTMLElement>('[data-git-action-branch-count]')!
    expect(targetFields.classList.contains('grid-cols-[max-content_minmax(0,1fr)]')).toBe(true)
    expect(projectPicker.parentElement).toBe(targetFields)
    expect(branchInput.parentElement?.parentElement).toBe(targetFields)
    expect(branchInput.classList.contains('w-full')).toBe(true)
    expect(branchCount.parentElement).toBe(branchInput.parentElement)
    expect(branchInput.getAttribute('aria-describedby')).toBe(branchCount.id)
    await act(async () => vi.waitFor(() => expect(projectPicker.title).toContain('repo')))
    await act(async () => projectPicker.click())
    const projectMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    expect(projectMenu.textContent).toContain('other')
    await act(async () =>
      [...projectMenu.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.trim() === 'other')!
        .click(),
    )
    // Checkable menus stay open by design; close the project picker before opening conditions.
    await act(async () => projectPicker.click())

    const conditionPicker = advanced.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.actions.trigger.conditions')}"]`,
    )!
    await act(async () => conditionPicker.click())
    const conditionMenu = document.querySelector<HTMLElement>('[data-context-menu]')!
    for (const condition of ['PULL', 'FETCH'] as const) {
      await act(async () =>
        [...conditionMenu.querySelectorAll<HTMLButtonElement>('button')]
          .find(
            (button) =>
              button.textContent?.trim() === t(gitActionTriggerConditionMessageKey(condition)),
          )!
          .click(),
      )
    }
    expect(conditionPicker.textContent).toContain(t('git.actions.trigger.condition.push'))
    expect(conditionPicker.textContent).toContain(t('git.actions.trigger.condition.pull'))
    expect(conditionPicker.textContent).toContain(t('git.actions.trigger.condition.fetch'))
    const fourthCondition = [...conditionMenu.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('git.actions.trigger.condition.commit'),
    )!
    expect(fourthCondition.disabled).toBe(true)

    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    nativeSetter?.call(branchInput, 'release/1; main')
    await act(async () => branchInput.dispatchEvent(new Event('input', { bubbles: true })))
    expect(branchInput.value).toBe('release/1; main')

    const timeoutSelector = `input[aria-label="${t('git.actions.trigger.promptSeconds')}"]`
    expect(advanced.querySelector<HTMLInputElement>(timeoutSelector)?.value).toBe('10')
    const autoToggle = advanced.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.actions.trigger.auto')}"]`,
    )!
    await act(async () => autoToggle.click())
    expect(advanced.querySelector(timeoutSelector)).toBeNull()
    await act(async () =>
      advanced
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.actions.trigger.auto')}"]`)!
        .click(),
    )
    expect(advanced.querySelector<HTMLInputElement>(timeoutSelector)?.value).toBe('10')

    const saveButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.save'),
    )!
    await act(async () => saveButton.click())
    expect(save).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][0][0].trigger?.branches).toEqual(['release/1', 'main'])
    expect(save.mock.calls[0][0][0].trigger?.projects).toEqual([projectKey, secondProjectKey])
    expect(save.mock.calls[0][0][0].trigger?.conditions).toEqual(['PUSH', 'PULL', 'FETCH'])
    expect(save.mock.calls[0][0][0].showOutput).toBeUndefined()
    expect(save.mock.calls[0][1]).toBe(true)
    expect(save.mock.calls[0][2]).toBe('r1')
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ revision: 'r2' }))
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('defaults a new trigger to PUSH when advanced settings are opened', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)

  try {
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root="/demo/repo"
          projectRoot="/demo/repo"
          config={{
            revision: 'r1',
            actions: [{ id: 'deploy', name: 'Deploy', command: 'echo deploy' }],
            showOutput: false,
          }}
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    const advancedToggle = [
      ...host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'),
    ].find((button) => button.textContent?.includes(t('git.actions.advanced')))!
    await act(async () => advancedToggle.click())
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`[aria-label="${t('git.actions.trigger.use')}"]`)!
        .click(),
    )
    const conditions = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.actions.trigger.conditions')}"]`,
    )!
    expect(conditions.textContent).toContain(t('git.actions.trigger.condition.push'))
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.unstubAllGlobals()
  }
})

it('normalizes branch input after one idle second and flushes the canonical value on save', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const projectRoot = '/demo/repo'
  const projectKey = await gitActionProjectKey(projectRoot)
  const configured: GitAction = {
    id: 'deploy',
    name: 'Deploy',
    command: 'echo deploy',
    trigger: {
      enabled: true,
      conditions: ['PUSH'],
      projects: [projectKey],
      branches: ['main'],
      promptTimeoutSeconds: 10,
      autoRun: false,
    },
  }
  const save = vi.spyOn(api, 'gitSaveActions').mockImplementation(async (actions, showOutput) => ({
    revision: 'r2',
    actions,
    showOutput,
  }))
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)

  try {
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root={projectRoot}
          projectRoot={projectRoot}
          config={{ revision: 'r1', actions: [configured], showOutput: false }}
          initial="deploy"
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    const branchInput = host.querySelector<HTMLInputElement>(
      `input[aria-label="${t('git.actions.trigger.branches')}"]`,
    )!
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    nativeSetter?.call(branchInput, '  release/1  ;   feature/topic  ')
    await act(async () => branchInput.dispatchEvent(new Event('input', { bubbles: true })))
    expect(branchInput.value).toBe('  release/1  ;   feature/topic  ')

    await act(async () => vi.advanceTimersByTimeAsync(999))
    expect(branchInput.value).toBe('  release/1  ;   feature/topic  ')
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(branchInput.value).toBe('release/1; feature/topic')

    const saveButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.save'),
    )!
    await act(async () => saveButton.click())
    expect(save.mock.calls[0][0][0].trigger?.branches).toEqual(['release/1', 'feature/topic'])
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('shows concise save feedback without persistent validation alerts', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const save = vi.spyOn(api, 'gitSaveActions')

  try {
    const branches = Array.from({ length: 257 }, (_, index) => `branch-${index}`)
    const tooManyBranches: GitActions = {
      revision: 'r1',
      showOutput: false,
      actions: [
        {
          id: 'deploy',
          name: 'Deploy',
          command: 'echo deploy',
          trigger: {
            enabled: false,
            conditions: ['PUSH'],
            projects: [],
            branches,
            promptTimeoutSeconds: 10,
            autoRun: false,
          },
        },
      ],
    }
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root="/demo/repo"
          config={tooManyBranches}
          initial="deploy"
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    const advancedToggle = [
      ...host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'),
    ].find((button) => button.textContent?.includes(t('git.actions.advanced')))
    await act(async () => advancedToggle?.click())
    expect(host.querySelector('section [role="alert"]')).toBeNull()
    expect(
      host.querySelector<HTMLInputElement>(
        `input[aria-label="${t('git.actions.trigger.branches')}"]`,
      )?.disabled,
    ).toBe(false)
    const saveButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.save'),
    )!
    expect(saveButton.disabled).toBe(false)
    await act(async () => saveButton.click())
    expect(host.querySelector('[data-git-action-save-notice]')?.textContent).toBe(
      t('git.actions.notice.trigger'),
    )
    expect(save).not.toHaveBeenCalled()

    await act(async () => renderer.render(null))
    const oversized: GitActions = {
      revision: 'r1',
      showOutput: false,
      actions: Array.from({ length: 8 }, (_, index) => ({
        id: `action-${index}`,
        name: `Action ${index}`,
        command: 'x'.repeat(8192),
      })),
    }
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root="/demo/repo"
          config={oversized}
          initial="action-0"
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    expect(host.querySelector('[role="alert"]')).toBeNull()
    const oversizedSaveButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.save'),
    )!
    expect(oversizedSaveButton.disabled).toBe(false)
    await act(async () => oversizedSaveButton.click())
    expect(host.querySelector('[data-git-action-save-notice]')?.textContent).toBe(
      t('git.actions.notice.tooLarge'),
    )
    expect(save).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('clears the inline save notice after a short delay', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  applyLocale('en')
  const initialGit = useGit.getState()
  const initialUi = useUi.getState()
  useGit.setState({ busy: null })
  const save = vi.spyOn(api, 'gitSaveActions')
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)

  try {
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root="/demo/repo"
          config={{
            revision: 'r1',
            actions: [{ id: 'deploy', name: '', command: '' }],
            showOutput: false,
          }}
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    const saveButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === t('common.save'),
    )!
    await act(async () => saveButton.click())
    const notice = host.querySelector<HTMLElement>('[data-git-action-save-notice]')!
    expect(notice.textContent).toBe(t('git.actions.notice.required'))
    await act(async () => vi.advanceTimersByTimeAsync(3000))
    expect(notice.textContent).toBe('')
    expect(save).not.toHaveBeenCalled()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initialGit, true)
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('continues a generated Action against the latest draft and releases the binding on close', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const initialUi = useUi.getState()
  const initialSettings = useSettings.getState()
  const root = '/demo/ai-action'
  const recordBehavior = vi.spyOn(aiApi, 'recordBehavior').mockResolvedValue(undefined)
  let draft: AiActionDraft | undefined
  function DraftProbe() {
    draft = useAiActionDraft(root)
    return null
  }
  const detect = vi
    .spyOn(aiApi, 'detect')
    .mockResolvedValue([
      { id: 'codex', name: 'Codex', installed: true, supported: true, version: '' },
    ])
  await discoverAgents(true)
  useSettings.setState({
    ai: { ...initialSettings.ai, enabled: true, agent: 'codex' },
    locale: 'en',
  })
  useUi.setState({ prompt: async () => 'Add a greeting' })
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  const context = { fingerprint: 'test', estimatedTokens: 1, large: false, truncated: false }
  const reply = (script: string) => ({ text: `\`\`\`sh\n${script}\n\`\`\``, recovered: false })
  try {
    await act(async () =>
      renderer.render(
        <>
          <DraftProbe />
          <GitActionsDialog
            root={root}
            config={{
              revision: 'r1',
              showOutput: true,
              actions: [{ id: 'a', name: 'Hello', command: 'echo old' }],
            }}
            onSaved={() => {}}
            onOutputStarted={() => {}}
            onClose={() => {}}
          />
        </>,
      ),
    )
    const button = host.querySelector<HTMLButtonElement>('button.ai-icon-control')!
    await act(async () => button.click())
    const task = takeAiTask(root)!
    expect(task.prompt).toContain('echo old')
    await act(async () => task.onResult!(reply('echo hello'), context))
    expect(host.querySelector('textarea')?.value).toBe('echo hello')
    const followup = draft!.task('Add completion')!
    expect(followup.prompt).toContain('echo hello')
    expect(followup.label).toContain('Add completion')
    await act(async () => followup.onResult!(reply('echo hello\necho done'), context))
    expect(host.querySelector('textarea')?.value).toBe('echo hello\necho done')
    await flushAiBehaviors(root)
    expect(recordBehavior.mock.calls).toEqual([
      [root, 'actionDraftFilled', 'Hello'],
      [root, 'actionDraftFilled', 'Hello'],
    ])
    const pending = draft!.task('Change again')!
    const textarea = host.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      textarea,
      'echo manual',
    )
    await act(async () => textarea.dispatchEvent(new Event('input', { bubbles: true })))
    expect(() => pending.onResult!(reply('echo stale'), context)).toThrow()
    expect(textarea.value).toBe('echo manual')
    const beforeClose = draft!.task('Change once more')!
    await act(async () => renderer.render(<DraftProbe />))
    expect(draft).toBeUndefined()
    expect(() => beforeClose.onResult!(reply('echo stale'), context)).toThrow()
    await flushAiBehaviors(root)
    expect(recordBehavior).toHaveBeenCalledTimes(2)
    detect.mockResolvedValue([
      { id: 'codex', name: 'Codex', installed: false, supported: true, version: '' },
    ])
    await act(async () => {
      await discoverAgents(true)
    })
    await act(async () =>
      renderer.render(
        <GitActionsDialog
          root={root}
          config={{
            revision: 'r1',
            showOutput: true,
            actions: [{ id: 'a', name: 'Hello', command: 'echo old' }],
          }}
          onSaved={() => {}}
          onOutputStarted={() => {}}
          onClose={() => {}}
        />,
      ),
    )
    expect(host.querySelector('button.ai-icon-control')).toBeNull()
    detect.mockResolvedValue([
      { id: 'codex', name: 'Codex', installed: true, supported: true, version: '' },
    ])
    await act(async () => {
      await discoverAgents(true)
    })
    expect(host.querySelector('button.ai-icon-control')).not.toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.setState(initialUi, true)
    useSettings.setState(initialSettings, true)
    detect.mockRestore()
    vi.unstubAllGlobals()
  }
})
