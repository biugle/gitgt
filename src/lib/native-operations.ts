let activeOperations = 0
const idleWaiters = new Set<() => void>()

/** Keep a per-WebView count of in-flight native IPC until each command settles. */
export function trackNativeOperation<T>(operation: Promise<T>): Promise<T> {
  activeOperations++
  return operation.finally(() => {
    activeOperations = Math.max(0, activeOperations - 1)
    if (activeOperations !== 0) return
    for (const resolve of idleWaiters) resolve()
    idleWaiters.clear()
  })
}

export function onNativeOperationsIdle(resolve: () => void): () => void {
  if (activeOperations === 0) {
    resolve()
    return () => {}
  }
  idleWaiters.add(resolve)
  return () => idleWaiters.delete(resolve)
}
