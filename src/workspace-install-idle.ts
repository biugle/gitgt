export type UpdateIdleWaiter = { resolve: () => void; reject: (error: Error) => void }

export async function waitForWorkspaceInstallIdle(
  signal: AbortSignal,
  isBusy: () => boolean,
  blocker: () => Error | undefined,
  waiters: Set<UpdateIdleWaiter>,
): Promise<void> {
  while (true) {
    const reason = blocker()
    if (reason) throw reason
    if (signal.aborted) throw new Error('Update installation preparation was cancelled')
    if (!isBusy()) return

    await new Promise<void>((resolve, reject) => {
      let settled = false
      let waiter!: UpdateIdleWaiter
      const finish = (error?: Error) => {
        if (settled) return
        settled = true
        waiters.delete(waiter)
        signal.removeEventListener('abort', abort)
        if (error) reject(error)
        else resolve()
      }
      waiter = {
        resolve: () => finish(),
        reject: (error) => finish(error),
      }
      const abort = () => finish(new Error('Update installation preparation was cancelled'))
      waiters.add(waiter)
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) abort()
      else {
        const currentBlocker = blocker()
        if (currentBlocker) finish(currentBlocker)
        else if (!isBusy()) finish()
      }
    })
  }
}
