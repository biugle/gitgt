import { sanitizeGitText } from '../../../lib/redact'
import { errorText } from './ipc'
import { budget } from './memoryBudget'
import { useUi } from '../store/ui'

/** Keep one bounded error. Authentication values never enter the dialog or clipboard. */
export function reportGitError(error: unknown, root = '', operation = '') {
  const params =
    error && typeof error === 'object' && 'params' in error
      ? ((error as { params?: Record<string, string> }).params ?? {})
      : {}
  const clean = sanitizeGitText
  const message = clean(errorText(error))
  useUi.getState().showGitFailure({
    startedAt: Date.now(),
    message: message.slice(0, budget.gitErrorChars()),
    root: clean(params.root ?? root),
    operation,
    command: clean(params.command ?? ''),
    exitCode: params.exitCode ?? '',
    truncated: message.length > budget.gitErrorChars(),
  })
}
