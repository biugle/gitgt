import { onNativeOperationsIdle } from './native-operations'

export function waitForNativeOperationsIdle(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted)
    return Promise.reject(new Error('Update installation preparation was cancelled'))
  return new Promise((resolve, reject) => {
    let settled = false
    let removeWaiter = () => {}
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      removeWaiter()
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve()
    }
    const abort = () => finish(new Error('Update installation preparation was cancelled'))
    removeWaiter = onNativeOperationsIdle(() => finish())
    if (!settled) signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
  })
}
