import { sanitizeGitText } from '../../../lib/redact'
import { errorCode, errorText } from './ipc'
import { budget } from './memoryBudget'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { recordErrorLog } from '../../../lib/error-log-api'

function paramsOf(error: unknown) {
  return error && typeof error === 'object' && 'params' in error
    ? ((error as { params?: Record<string, string> }).params ?? {})
    : {}
}

function detailsOf(error: unknown, root: string, operation: string) {
  const clean = sanitizeGitText
  const params = paramsOf(error)
  const message = clean(errorText(error))
  const repository = clean(params.root ?? root)
  const exitCode = clean(params.exitCode ?? '')
  return { clean, message, repository, exitCode, params, operation: clean(operation) }
}

/** Log a caught Git failure without opening or updating the Git error surface. */
export function logGitError(error: unknown, root = '', operation = '') {
  if (errorCode(error) === 'git.readCancelled') return
  const {
    message,
    repository,
    exitCode,
    operation: safeOperation,
  } = detailsOf(error, root, operation)
  recordErrorLog({
    time: new Date().toISOString(),
    kind: 'git-operation',
    reason: message.slice(0, budget.gitErrorChars()),
    // Git command history remains a separate store; only operation context is retained here.
    content: [
      safeOperation ? `Operation: ${safeOperation}` : '',
      repository ? `Repository: ${repository}` : '',
      exitCode ? `Exit code: ${exitCode}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  })
}

/** Keep one bounded error. Authentication values never enter the dialog or clipboard. */
export function reportGitError(error: unknown, root = '', operation = '') {
  // Read cancellations are normal when a view is abandoned and are not failures to retain.
  if (errorCode(error) === 'git.readCancelled') return
  const { clean, message, repository, exitCode, params } = detailsOf(error, root, operation)
  logGitError(error, root, operation)
  const affectedRoot = root || params.root || ''
  if (affectedRoot && useWorkspace.getState().activeRootId !== affectedRoot) return
  useUi.getState().showGitFailure({
    startedAt: Date.now(),
    message: message.slice(0, budget.gitErrorChars()),
    root: repository,
    operation,
    command: clean(params.command ?? ''),
    exitCode,
    truncated: message.length > budget.gitErrorChars(),
    hookFailure: params.failedHook === 'true',
  })
}
