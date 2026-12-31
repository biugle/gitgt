import { t } from '../git/i18n'
import {
  api,
  type GitBranch,
  type GitStatus,
  type GitGraphCommit,
  type GitFile,
} from '../git/lib/ipc'
import { jumpToGitCommit } from '../git/lib/gitGraphState'
import { defaultFetchRemote } from '../git/lib/gitFetch'
import { createBranch } from '../git/lib/actions'
import { performStashAction } from '../git/lib/gitStashActions'
import { checkoutBranch, fetchRepository, updateIndexFiles, useGit } from '../git/store/git'
import { useWorkspace } from '../git/store/workspace'
import { useSettings } from '../git/store/settings'
import { aiApi, type AiScope } from './api'
import {
  category,
  describe,
  label,
  parsePlan,
  planPrompt,
  validPath,
  type Step,
} from './assistant-plan'
import { commitSubjectPrompt, saveCommitSuggestion } from './commit-suggestion'
import { aiForegroundActive, locateAiFile, reviewTask, setAiForeground } from './entry'
import { taskRoute } from './preferences'
import { reviewMetadata, reviewOutput } from './review-prompts'

export type AssistantNavigation = {
  open: (page: 'files' | 'history' | 'branch' | 'worktree' | 'commit' | 'pull' | 'push') => void
  branch: (target: GitBranch) => Promise<void>
  integrate: (kind: 'merge' | 'rebase', branch: GitBranch, current: string) => void
}
type Progress = {
  plan: (steps: Step[]) => void
  start: (index: number) => void
  result: (index: number, text: string) => void
  approve: (title: string, details: string, allowSummary?: boolean) => Promise<void | 'summary'>
}
function changed(): never {
  throw new Error(label('操作目标已变化'))
}
const files = (items: GitFile[]) => items.map((item) => item.path)
const previewRows = 40
function bounded<T>(lines: T[], format: (item: T) => string, max = previewRows) {
  const output = lines.slice(0, max).map(format).join('\n')
  return output.length > 12000 || lines.length > max
    ? output.slice(0, 12000) + '\n' + label('仅显示部分结果')
    : output || '—'
}
const log = (commits: GitGraphCommit[]) =>
  bounded(commits, (c) => [c.sha.slice(0, 12), c.author, c.subject].join(' · '), 10)
const identity = (status: GitStatus) =>
  [status.branch, status.head, status.operation?.label].filter(Boolean).join(' · ')

export async function executeAssistant(
  root: string,
  input: string,
  navigation: AssistantNavigation,
  signal: AbortSignal,
  ui: Progress,
) {
  const generation = useWorkspace.getState().viewGeneration
  const verify = () => {
    signal.throwIfAborted()
    const workspace = useWorkspace.getState()
    const settings = useSettings.getState().ai
    if (
      workspace.activeRootId !== root ||
      workspace.viewGeneration !== generation ||
      !settings.enabled ||
      !settings.assistantEnabled
    )
      changed()
    return settings
  }
  const idle = () => {
    verify()
    const state = useGit.getState()
    if (
      state.busy ||
      state.isIndexPending(root) ||
      state.actionExecution ||
      state.pendingActionPrompts ||
      state.pendingActionTriggers
    )
      throw new Error(t('git.actions.runBusy'))
  }
  const readId = crypto.randomUUID()
  let active = ''
  const cancel = () => {
    if (active) void aiApi.cancel(active).catch(() => {})
    void api.gitCancelRead(readId).catch(() => {})
  }
  const status = async () => {
    verify()
    const current = await api.gitStatus(root, readId)
    verify()
    if (!current.isRepo || current.error) changed()
    return current
  }
  const branch = async (name: string, local = false) => {
    const matches = (await api.gitBranches(root, readId)).branches.filter(
      (b) => b.name === name && (!local || b.kind === 'local'),
    )
    verify()
    if (matches.length !== 1) changed()
    return matches[0]
  }
  const guard = async () => {
    verify()
    active = crypto.randomUUID()
    const { fingerprint } = await aiApi.context(
      root,
      { kind: 'assistantGuard' },
      active,
      false,
      false,
    )
    active = ''
    verify()
    if (!fingerprint) changed()
    return fingerprint
  }
  const ask = async (
    task: 'assistant' | 'risk' | 'compare' | 'commitDraft',
    scope: AiScope,
    prompt: string,
    title: string,
  ) => {
    const settings = verify()
    const route = taskRoute(settings, task)
    const id = (active = crypto.randomUUID())
    const context = await aiApi.context(root, scope, id, false, false)
    verify()
    if (context.branchMatch) {
      await aiApi.cancel(id)
      active = ''
      return {
        context,
        settings,
        text: label(
          context.branchMatch === 'commit' ? '两分支指向同一提交' : '两分支提交不同但内容一致',
        ),
        partial: false,
      }
    }
    const estimate =
      context.estimatedTokens + Math.ceil((new TextEncoder().encode(prompt).length + 1024) / 3)
    let full = task !== 'assistant'
    if (context.large || estimate > 24000) {
      const choice = await ui.approve(
        label('继续完整分析'),
        [title, label('请求范围较大'), '~' + estimate + ' Token'].join(' · '),
        full,
      )
      if (choice === 'summary') full = false
      verify()
    }
    const reply = await aiApi.run({
      root,
      id,
      route,
      task,
      scope,
      label: title,
      prompt,
      fingerprint: context.fingerprint,
      full,
      conversation: false,
      carryHistory: false,
    })
    active = ''
    verify()
    if (!reply.text.trim()) changed()
    return {
      context,
      settings,
      text: reply.text,
      partial: !full || context.omitted || context.truncated,
    }
  }

  // Keep executable callbacks local. The model supplies only validated names and exact targets.
  const preview = async (step: Step, current: GitStatus) => {
    idle()
    const state = useGit.getState()
    let fingerprint = await guard()
    let targets: string[] = []
    let write: () => Promise<boolean>
    switch (step.action) {
      case 'stage':
      case 'stageAll':
      case 'unstage':
      case 'unstageAll': {
        const stage = step.action === 'stage' || step.action === 'stageAll'
        const choices = stage ? [...current.changes, ...current.untracked] : current.staged
        const paths = 'paths' in step ? step.paths : files(choices)
        if (!paths.length || paths.length > 256) changed()
        const byPath = new Map(choices.map((file) => [file.path, file]))
        const rows = paths.map((path) => {
          const row = byPath.get(path)
          if (!row || !validPath(path) || (row.originalPath && !validPath(row.originalPath)))
            changed()
          return row
        })
        targets = rows.map(
          ({ status, path, originalPath }) =>
            `${status} ${originalPath ? originalPath + ' → ' : ''}${path}`,
        )
        fingerprint += JSON.stringify(
          rows.map(({ status, path, originalPath }) => [status, path, originalPath]),
        )
        write = () => updateIndexFiles(root, rows, !stage)
        break
      }
      case 'checkout': {
        const target = await branch(step.branch, true)
        if (target.current) changed()
        targets = [target.name, target.sha]
        write = () => checkoutBranch(root, target)
        break
      }
      case 'createBranch':
      case 'createAndSwitch': {
        if (
          !current.head ||
          (await api.gitBranches(root, readId)).branches.some(
            (b) => b.kind === 'local' && b.name === step.branch,
          )
        )
          changed()
        targets = [step.branch]
        write = () => createBranch(root, step.branch, step.action === 'createAndSwitch')
        break
      }
      case 'fetch': {
        const refs = await api.gitRepositoryRefs(root, readId)
        const options = await api.gitProjectPreferences(root)
        if (!refs.remotes.length) throw new Error(t('error.git.noRemote'))
        const remote = defaultFetchRemote(refs)
        const remotes = options.fetchAllRemotes
          ? refs.remotes
          : refs.remotes.filter((item) => item.name === remote)
        if (!remotes.length || remotes.length > 256) changed()
        targets = remotes.map((item) => item.name)
        if (options.fetchPrune) targets.push(t('git.fetch.prune'))
        if (options.fetchTags) targets.push(t('git.fetch.tags'))
        // Compare endpoint changes locally. URLs may contain credentials.
        fingerprint += JSON.stringify([
          remotes,
          options.fetchAllRemotes,
          options.fetchPrune,
          options.fetchTags,
        ])
        write = () => fetchRepository(root)
        break
      }
      case 'stash': {
        targets = files([...current.staged, ...current.changes])
        if (!targets.length || targets.length > 256 || !targets.every(validPath)) changed()
        if (current.operation) targets.unshift(label('贮藏操作提醒'))
        write = () => state.stashChanges(root)
        break
      }
      case 'applyStash': {
        const entry = (await api.gitStashList(root)).entries.find(
          (e) => e.selector === step.selector,
        )
        if (!entry) changed()
        targets = [entry.selector, entry.sha, entry.message.slice(0, 500)]
        write = () => performStashAction(root, entry, 'apply')
        break
      }
      default:
        changed()
    }
    idle()
    const details = [root, identity(current), ...targets].join('\n')
    if (details.length > 32768) changed()
    return { details, fingerprint, write }
  }

  const run = async (step: Step, current: GitStatus) => {
    if (category(step) === 'write') {
      const before = await preview(step, current)
      await ui.approve(describe(step), before.details)
      const after = await preview(step, await status())
      if (before.details !== after.details || before.fingerprint !== after.fingerprint) changed()
      idle()
      if (!(await after.write())) throw new Error(t('git.commandHistory.failure'))
      if (step.action === 'fetch') await useGit.getState().refresh(root, true)
      return t('git.commandHistory.success')
    }
    switch (step.action) {
      case 'status':
      case 'staged': {
        const rows: (string | GitFile)[] = [identity(current)]
        const group = (title: string, items: GitFile[]) => {
          if (rows.length > previewRows) return
          // Keep one extra row so the preview can signal truncation.
          rows.push(title + ' (' + items.length + ')', ...items.slice(0, previewRows - rows.length))
        }
        if (step.action === 'status') group(t('git.section.conflicts'), current.conflicts)
        group(t('git.section.staged'), current.staged)
        if (step.action === 'status') {
          group(t('git.section.changes'), current.changes)
          group(t('git.section.untracked'), current.untracked)
        }
        return bounded(rows, (row) => (typeof row === 'string' ? row : row.status + ' ' + row.path))
      }
      case 'branches':
        return bounded(
          (await api.gitBranches(root, readId)).branches,
          (b) => (b.current ? '* ' : '') + b.name + ' · ' + b.sha.slice(0, 12),
        )
      case 'history':
        return log(
          (
            await api.gitGraphPage(root, readId, {
              scope: 'current',
              remote: false,
              ascending: false,
              search: '',
              offset: 0,
              limit: 10,
              snapshot: null,
              light: true,
            })
          ).commits,
        )
      case 'fileHistory':
        return log((await api.gitFileHistory(root, step.path, null, 0, readId)).entries)
      case 'risk':
      case 'compare': {
        if (step.action === 'risk' && !current.staged.length)
          throw new Error(t('error.git.nothingStaged'))
        const target = step.action === 'compare' ? await branch(step.branch) : null
        const scope: AiScope = target
          ? {
              kind: 'branch',
              revision: 'refs/' + (target.kind === 'local' ? 'heads/' : 'remotes/') + target.name,
            }
          : { kind: 'staged' }
        const { ai, locale } = useSettings.getState()
        const prompt = [
          ai.prompts.review,
          reviewTask(scope, describe(step), step.action).prompt,
          reviewOutput(step.action),
          'Reply in locale ' + locale,
        ].join('\n')
        const reply = await ask(step.action, scope, prompt, describe(step))
        const level = reviewMetadata(reply.text).riskLevel
        return {
          text: reply.partial ? label('仅显示部分结果') + '\n' + reply.text : reply.text,
          pause: level >= 4 || (step.action === 'risk' && (!level || reply.partial)),
        }
      }
      case 'draft': {
        if (
          current.conflicts.length ||
          current.operation ||
          (!current.staged.length && !current.changes.length && !current.untracked.length)
        )
          changed()
        const result = await ask(
          'commitDraft',
          { kind: 'commitDraft' },
          commitSubjectPrompt(verify().prompts.commit),
          'Commit suggestion',
        )
        return saveCommitSuggestion(root, result.settings, current, result.context, result.text)
      }
      case 'merge':
      case 'rebase': {
        const target = await branch(step.branch)
        idle()
        if (target.current) changed()
        navigation.integrate(step.action, target, current.branch)
        break
      }
      case 'locateBranch':
        await navigation.branch(await branch(step.branch))
        break
      case 'locateCommit':
      case 'cherryPick': {
        const detail = await api.gitGraphDetail(root, readId, step.sha)
        verify()
        if (detail.sha !== step.sha) changed()
        navigation.open('history')
        jumpToGitCommit(root, detail.sha)
        break
      }
      case 'openDiff':
        if (
          !files([
            ...current.staged,
            ...current.changes,
            ...current.untracked,
            ...current.conflicts,
          ]).includes(step.path)
        )
          changed()
        navigation.open('files')
        locateAiFile(root, step.path, 1)
        break
      case 'openHistory':
        navigation.open('history')
        break
      case 'files':
      case 'commit':
      case 'worktree':
      case 'branch':
      case 'pull':
      case 'push':
        idle()
        if (step.action === 'pull' && current.operation)
          throw new Error(t('error.git.operationActive'))
        navigation.open(step.action)
        break
      default:
        changed()
    }
    return label('打开操作界面')
  }

  verify()
  if (aiForegroundActive(root)) throw new Error(label('当前项目已有 AI 任务'))
  setAiForeground(root, readId, 'assistant')
  signal.addEventListener('abort', cancel)
  try {
    const initial = await status()
    const plan = parsePlan(
      (await ask('assistant', { kind: 'assistant' }, planPrompt(input), label('AI 操作助手'))).text,
    )
    ui.plan(plan)
    let expected = identity(initial)
    for (const [index, step] of plan.entries()) {
      verify()
      ui.start(index)
      const current = await status()
      if (identity(current) !== expected) changed()
      const follow = category(step) === 'review' && index + 1 < plan.length
      const prior = follow ? await guard() : null
      const result = await run(step, current)
      const text = typeof result === 'string' ? result : result.text
      ui.result(
        index,
        text.length > 16000 ? text.slice(0, 16000) + '\n' + label('仅显示部分结果') : text,
      )
      verify()
      if (typeof result !== 'string' && result.pause) throw new Error(label('风险暂停'))
      if (prior && prior !== (await guard())) changed()
      if (category(step) === 'write') {
        const next = await status()
        expected = identity(next)
        if (index + 1 < plan.length && next.conflicts.length) changed()
        if (step.action === 'checkout' || step.action === 'createAndSwitch') {
          if (next.branch !== step.branch) changed()
        } else if (next.branch !== current.branch || next.head !== current.head) changed()
      }
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    if (active && !signal.aborted) void aiApi.cancel(active).catch(() => {})
    setAiForeground(root, readId, null)
  }
}
