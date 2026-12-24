import { afterEach, expect, it, vi } from 'vitest'
import { markAiActivationPending, mascotHop, playAiActivation, playMascotPoke } from './motion'
import { selectCast } from './MascotCharacter'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.replaceChildren()
  delete document.documentElement.dataset.reduceMotion
  delete document.documentElement.dataset.aiFrameSweep
  delete document.documentElement.dataset.mascotPoke
})

it('keeps all regular and holiday characters available while favoring the holiday', () => {
  const ordinary = ['a', 'b', 'c', 'd']
  const festive = ['e', 'f', 'g']
  const choices = Array.from({ length: 36 }, (_, i) => selectCast(i, festive, ordinary))
  expect(choices.filter((choice) => choice.festive)).toHaveLength(24)
  expect(new Set(choices.map((choice) => choice.preset))).toEqual(
    new Set([...ordinary, ...festive]),
  )
  expect(selectCast(0, [], ordinary)).toEqual({ preset: 'a', festive: false })
})

it('plays only one activation per enable, independently of a previous introduction', () => {
  vi.useFakeTimers()
  const entered = vi.fn()
  window.addEventListener('gitgt:ai-activated', entered)
  try {
    for (let i = 0; i < 2; i++) {
      markAiActivationPending(true)
      expect(playAiActivation()).toBe(true)
      expect(playAiActivation()).toBe(false)
      expect(document.documentElement.dataset.aiFrameSweep).toBe('true')
      vi.advanceTimersByTime(2900)
      expect(document.documentElement.dataset.aiFrameSweep).toBeUndefined()
    }
    expect(entered).toHaveBeenCalledTimes(2)
  } finally {
    window.removeEventListener('gitgt:ai-activated', entered)
  }
})

it.each([true, false])(
  'uses the moving footer position for both dialog directions (reverse %s)',
  async (reverse) => {
    vi.useFakeTimers()
    document.body.innerHTML =
      '<div data-ai-mascot-slot><button class="ai-mascot"></button></div><button class="ai-footer-entry"></button><div class="ai-bubble"><span class="ai-mascot"></span></div>'
    const footer = document.querySelector<HTMLElement>('.ai-mascot')!
    footer.getBoundingClientRect = () => new DOMRect(320, 500, 20, 20)
    document.querySelector('.ai-bubble .ai-mascot')!.getBoundingClientRect = () =>
      new DOMRect(180, 90, 20, 20)
    const done = vi.fn()
    let finish!: () => void
    const finished = new Promise<void>((resolve) => {
      finish = resolve
    })
    const original = HTMLElement.prototype.animate
    HTMLElement.prototype.animate = () => ({ finished, cancel: vi.fn() }) as unknown as Animation
    try {
      playMascotPoke(reverse, done)
      expect(document.querySelector<HTMLElement>('.ai-mascot-flight')!.style.left).toBe(
        reverse ? '190px' : '330px',
      )
      expect(done).not.toHaveBeenCalled()
      finish()
      await finished
      expect(done).toHaveBeenCalledTimes(1)
      expect(document.querySelector('.ai-mascot-flight')).toBeNull()
    } finally {
      if (original) HTMLElement.prototype.animate = original
      else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    }
  },
)

it('uses the same landing position for walking and reverse exit and skips flights under reduced motion', () => {
  const frames = mascotHop(100, 40, false)
  expect(frames.at(-1)?.transform).toContain('translate(40px, 0px)')
  expect(mascotHop(100, 40, true).at(-1)).toEqual(frames.at(-1))
  document.documentElement.dataset.reduceMotion = 'true'
  const done = vi.fn()
  playMascotPoke(true, done)
  expect(done).toHaveBeenCalledTimes(1)
})

it('cancels the activation sweep when AI is switched off mid-animation', () => {
  vi.useFakeTimers()
  markAiActivationPending(true)
  playAiActivation()
  vi.advanceTimersByTime(600)
  markAiActivationPending(false)
  expect(document.documentElement.dataset.aiFrameSweep).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
  expect(playAiActivation()).toBe(false)
})

it('ignores a late flight completion after an explicit toggle or project switch', async () => {
  document.body.innerHTML =
    '<div data-ai-mascot-slot><button class="ai-mascot"></button></div><button class="ai-footer-entry"></button>'
  const done = vi.fn()
  const cancel = vi.fn()
  const original = HTMLElement.prototype.animate
  HTMLElement.prototype.animate = () =>
    ({ finished: Promise.resolve(), cancel }) as unknown as Animation
  try {
    playMascotPoke(false, done)?.()
    await Promise.resolve()
    expect(cancel).toHaveBeenCalledOnce()
    expect(done).not.toHaveBeenCalled()
    playMascotPoke(false, done)
    document.querySelector('.ai-footer-entry')!.remove()
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    expect(document.querySelector('.ai-mascot-flight')).toBeNull()
  } finally {
    if (original) HTMLElement.prototype.animate = original
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  }
})
