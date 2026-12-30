import { api, errorCode, type GitAction, type GitActionTitleColor } from './ipc'
import { branchMutation, publishBusyState, useGit } from '../store/git'
import { useUi } from '../store/ui'
import { useTaskStore, type TaskExecution } from '../store/tasks'
import { reportGitError } from './gitErrors'
import { t } from '../i18n'
import actionDefaults from './gitActionDefaults.json'

const actionTitleColorClasses: Record<GitActionTitleColor, string> = {
  default: '',
  accent: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
}

export function gitActionTitleClass(color?: GitActionTitleColor): string {
  return actionTitleColorClasses[color ?? 'default']
}

export function gitActionMenuTone(
  color?: GitActionTitleColor,
): Exclude<GitActionTitleColor, 'default'> | undefined {
  return color && color !== 'default' ? color : undefined
}

function waitForTask(id: string): Promise<TaskExecution> {
  const current = useTaskStore.getState().executions[id]
  if (!current) return Promise.reject({ code: 'git.readCancelled', params: {} })
  if (current.reaped !== false && !['starting', 'running'].includes(current.status))
    return Promise.resolve(current)
  return new Promise((resolve, reject) => {
    const stop = useTaskStore.subscribe((state) => {
      const execution = state.executions[id]
      if (!execution) {
        stop()
        reject({ code: 'git.readCancelled', params: {} })
        return
      }
      if (execution.reaped !== false && !['starting', 'running'].includes(execution.status)) {
        stop()
        resolve(execution)
      }
    })
  })
}
/** Keep the Git/index/edit lock until the managed process has exited, including stop/failure. */
export async function runGitAction(
  root: string,
  action: GitAction,
  started: (id: string) => void,
  showOutput = false,
  dialogFeedback?: (message: string, kind: 'success' | 'warning' | 'error') => void,
): Promise<boolean> {
  const state = useGit.getState()
  const feedback = dialogFeedback ?? useUi.getState().toast
  if (state.actionExecution || state.busy) {
    feedback(t('git.actions.runBusy'), 'warning')
    return false
  }
  const actionExecutionId = crypto.randomUUID()
  useGit.setState({
    actionExecution: {
      id: actionExecutionId,
      name: action.name,
      root,
      ...(dialogFeedback ? { inDialog: true } : {}),
    },
  })
  publishBusyState()
  let taskStarted = false
  let outcome: TaskExecution['status'] | null = null
  try {
    const completed = await branchMutation(
      root,
      action.name,
      async () => {
        if (!(await api.gitStatus(root)).isRepo) throw { code: 'git.notRepo', params: {} }
        const tasks = useTaskStore.getState()
        const id = await tasks.run(root, {
          id: `git-action:${action.id}`,
          label: action.name,
          command: action.command,
          source: 'Git',
          cwd: '',
        })
        if (!id) throw { code: 'git.readCancelled', params: {} }
        taskStarted = true
        started(id)
        const execution = await waitForTask(id)
        if (execution.status === 'timeout') {
          const seconds = actionDefaults.limits.actionTimeoutSeconds
          tasks.append(id, `\n${t('git.actions.timeoutOutput', { seconds })}\n`)
          throw {
            code: 'git.actionTimedOut',
            params: {
              seconds: String(seconds),
              root,
              command: action.command,
              exitCode: String(execution.code ?? 124),
            },
          }
        }
        if (execution.status === 'failed')
          throw {
            code: 'message',
            params: {
              root,
              command: action.command,
              exitCode: String(execution.code ?? ''),
              message: execution.output,
            },
          }
        outcome = execution.status
      },
      true,
      true,
      (error) => {
        if (errorCode(error) === 'git.readCancelled') return
        const timedOut = errorCode(error) === 'git.actionTimedOut'
        const failureMessage = timedOut
          ? t('git.actions.resultTimedOut', {
              seconds: actionDefaults.limits.actionTimeoutSeconds,
              name: action.name,
            })
          : `${t('git.actions.resultFailed')}: ${action.name}`
        feedback(failureMessage, 'error')
        if (!showOutput || !taskStarted) reportGitError(error, root, action.name)
      },
    )
    if (completed) {
      const stopped = outcome === 'stopped'
      feedback(
        `${t(stopped ? 'git.actions.resultStopped' : 'git.actions.resultSuccess')}: ${action.name}`,
        stopped ? 'warning' : 'success',
      )
    }
    return completed
  } finally {
    useGit.setState((current) =>
      current.actionExecution?.id === actionExecutionId ? { actionExecution: null } : {},
    )
    publishBusyState()
  }
}

/** Shared confirmation and execution path for Actions launched from an external menu. */
export async function confirmAndRunGitAction(
  root: string,
  action: GitAction,
  showOutput: boolean,
  onOutputStarted: (id: string) => void,
): Promise<void> {
  const effectiveShowOutput = action.showOutput ?? showOutput
  const confirmed = await useUi.getState().confirm({
    title: action.name,
    message: t('git.actions.runConfirm', { command: action.command }),
    danger: true,
  })
  if (!confirmed) return
  await runGitAction(
    root,
    action,
    (id) => {
      if (effectiveShowOutput) onOutputStarted(id)
    },
    effectiveShowOutput,
  )
}
