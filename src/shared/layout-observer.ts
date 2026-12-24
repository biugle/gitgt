/** Publish measurements outside ResizeObserver delivery, keeping the latest size per target. */
export function createLayoutObserver(update: (entries: ResizeObserverEntry[]) => void) {
  let frame: number | undefined
  const pending = new Map<Element, ResizeObserverEntry>()
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) pending.set(entry.target, entry)
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      const latest = [...pending.values()]
      pending.clear()
      update(latest)
    })
  })
  return {
    observe: (target: Element, options?: ResizeObserverOptions) =>
      observer.observe(target, options),
    disconnect() {
      observer.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = undefined
      pending.clear()
    },
  }
}
