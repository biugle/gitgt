import { nativeCall } from './api'
import { sanitizeGitText } from './redact'

/** The on-disk log filename, shown next to the About action. */
export const ERROR_LOG_FILE_NAME = 'error.log'

/** A failure as stored on disk: time, type (source), reason (message) and content (stack/detail). */
export type ErrorLogEntry = {
  time: string
  kind: string
  reason: string
  content: string
}

export type CapturedErrorSeverity = 'warning' | 'error'

/** Append a captured application failure without ever masking the original error path. */
export function recordErrorLog(entry: ErrorLogEntry): void {
  try {
    const pending = appendErrorLog({
      ...entry,
      kind: entry.kind.slice(0, 128),
      reason: sanitizeGitText(entry.reason).slice(0, 12_000),
      content: sanitizeGitText(entry.content).slice(0, 24_000),
    })
    void pending.then(
      () => undefined,
      () => undefined,
    )
  } catch {
    // Logging is best-effort; it must not replace the error being reported.
  }
}

/** Convert a caught software error into a bounded local record without changing control flow. */
export function recordCapturedError(
  error: unknown,
  kind: string,
  reason?: string,
  severity: CapturedErrorSeverity = 'error',
): void {
  if (severity !== 'error') return
  let detail = ''
  let message = reason ?? ''
  if (error instanceof Error) {
    if (!message) message = error.message || error.name
    detail = error.stack ?? ''
  } else if (typeof error === 'string') {
    if (!message) message = error
    detail = error
  } else {
    try {
      detail = JSON.stringify(error, null, 2) ?? String(error)
      if (!message) message = detail.replace(/\s+/g, ' ').slice(0, 240)
    } catch {
      detail = String(error)
      if (!message) message = detail
    }
  }
  recordErrorLog({
    time: new Date().toISOString(),
    kind,
    reason: message || 'Unknown error',
    content: detail,
  })
}

/** Create the app-owned error log file (empty) if it is not there yet. */
export const ensureErrorLog = (): Promise<string> => nativeCall<string>('ensure_error_log')

/** Append one captured failure to the local error log. */
export const appendErrorLog = (entry: ErrorLogEntry): Promise<void> =>
  nativeCall<void>('append_error_log', { entry })

/** Open the log file's folder and select the file, using the platform file manager. */
export const revealErrorLog = (): Promise<void> => nativeCall<void>('reveal_error_log')
