const listeners = new Set<(reason: string) => void>()
export function onMemoryReclaim(callback: (reason: string) => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
export function reclaimGitMemory(reason = 'idle') {
  for (const listener of listeners) listener(reason)
}
