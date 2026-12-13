import { nativeCall } from './api'

/** The on-disk log filename, shown next to the About action. */
export const ERROR_LOG_FILE_NAME = 'error.log'

/** A failure as stored on disk: time, type (source), reason (message) and content (stack/detail). */
export type ErrorLogEntry = {
  time: string
  kind: string
  reason: string
  content: string
}

/** Create the app-owned error log file (empty) if it is not there yet. */
export const ensureErrorLog = (): Promise<string> => nativeCall<string>('ensure_error_log')

/** Append one captured failure to the local error log. */
export const appendErrorLog = (entry: ErrorLogEntry): Promise<void> =>
  nativeCall<void>('append_error_log', { entry })

/** Open the log file's folder and select the file, using the platform file manager. */
export const revealErrorLog = (): Promise<void> => nativeCall<void>('reveal_error_log')
