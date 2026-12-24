let activationPending = false
let mascotTimer: ReturnType<typeof setTimeout> | undefined
let frameSweepTimer: ReturnType<typeof setTimeout> | undefined

export function motionReduced() {
  return (
    document.documentElement.dataset.reduceMotion === 'true' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  )
}

export function markAiActivationPending(enabled: boolean) {
  activationPending = enabled
  if (!enabled) {
    clearTimeout(frameSweepTimer)
    delete document.documentElement.dataset.aiFrameSweep
  }
}

export function playAiActivation() {
  if (!activationPending) return false
  activationPending = false
  window.dispatchEvent(new Event('gitgt:ai-activated'))
  return playAiFrameSweep()
}

/** Play a one-shot sweep around the application's outer frame. */
export function playAiFrameSweep() {
  if (motionReduced()) return false
  const element = document.documentElement
  delete element.dataset.aiFrameSweep
  void element.offsetWidth
  element.dataset.aiFrameSweep = 'true'
  clearTimeout(frameSweepTimer)
  frameSweepTimer = setTimeout(() => {
    delete element.dataset.aiFrameSweep
  }, 2900)
  return true
}

export function mascotHop(from: number, to: number, entrance: boolean) {
  const point = (
    progress: number,
    y: number,
    angle: number,
    scale: string,
    offset: number,
  ): { transform: string; offset: number; opacity?: number } => ({
    transform: `translate(${from + (to - from) * progress}px, ${y}px) rotate(${angle}deg) scale(${scale})`,
    offset,
  })
  const direction = Math.sign(to - from)
  return [
    { ...point(0, -2, -direction * 12, '0.72', 0), opacity: entrance ? 0 : 1 },
    { ...point(0.21, -25, direction * 11, '1.2', 0.18), opacity: 1 },
    point(0.39, 2, -direction * 8, '0.88, 0.74', 0.36),
    point(0.62, -17, direction * 8, '1.13', 0.56),
    point(0.8, 1, -direction * 5, '0.94, 0.84', 0.73),
    point(0.98, -7, direction * 4, '1.09', 0.91),
    point(1, 0, 0, '1', 1),
  ]
}

export function playMascotPoke(reverse: boolean, done: () => void) {
  const footer = document.querySelector<HTMLElement>('[data-ai-mascot-slot] .ai-mascot')
  const other = document.querySelector<HTMLElement>(
    reverse ? '.ai-bubble .ai-mascot' : '.ai-footer-entry',
  )
  if (motionReduced() || !footer || !other || !footer.animate) {
    done()
    return
  }
  const from = (reverse ? other : footer).getBoundingClientRect()
  const to = (reverse ? footer : other).getBoundingClientRect()
  const flight = document.createElement('span')
  flight.className = 'ai-mascot-flight'
  flight.setAttribute('aria-hidden', 'true')
  flight.style.left = `${from.x + from.width / 2}px`
  flight.style.top = `${from.y + from.height / 2}px`
  document.body.append(flight)
  const x = to.x + to.width / 2 - from.x - from.width / 2
  const y = to.y + to.height / 2 - from.y - from.height / 2
  const animation = flight.animate(
    [
      { opacity: 0.7, transform: 'translate(0, 0) scale(0.5)' },
      {
        opacity: 1,
        transform: `translate(${x * 0.48}px, ${y * 0.48 - 14}px) scale(1.3)`,
        offset: 0.48,
      },
      { opacity: 0.25, transform: `translate(${x}px, ${y}px) scale(0.65)` },
    ],
    { duration: 640, easing: 'cubic-bezier(0.45, 0, 0.85, 0.55)' },
  )
  let cancelled = false
  void animation.finished.then(
    () => {
      flight.remove()
      if (
        cancelled ||
        !footer.isConnected ||
        !other.isConnected ||
        footer.closest('[data-exiting]')
      )
        return
      if (!reverse) {
        document.documentElement.dataset.mascotPoke = 'true'
        clearTimeout(mascotTimer)
        mascotTimer = setTimeout(() => delete document.documentElement.dataset.mascotPoke, 620)
      }
      done()
    },
    () => flight.remove(),
  )
  return () => {
    cancelled = true
    animation.cancel()
    flight.remove()
  }
}
