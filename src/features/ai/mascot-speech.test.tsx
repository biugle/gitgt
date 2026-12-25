import { readFileSync } from 'node:fs'
import { act, useEffect } from 'react'
import { notify } from '../../shared/notice'
import { expect, it, vi } from 'vitest'
import { LOCALES } from '../../shared/locale'
import { mountShellMascot } from './ShellMascot'
import { idleMoves, nextIndex } from './mascot-speech'
import { publishMascotProject } from './mascot-project'
import { setAiBackground, setAiForeground } from './entry'
import type { UpdateState } from '../../lib/api'

vi.mock('./MascotCharacter', () => ({
  default: ({ arrived }: { arrived: () => void }) => {
    useEffect(arrived, [arrived])
    return null
  },
}))

it('provides a full set of distinct lines in each supported language', async () => {
  const catalogs = import.meta.glob<{ default: Record<string, string[]> }>('./phrases/*.ts')
  for (const { id } of LOCALES) {
    const { default: lines } = await catalogs[`./phrases/${id}.ts`]()
    for (const [kind, size] of Object.entries({
      click: 50,
      idle: 50,
      thinking: 20,
      refresh: 20,
      success: 10,
      error: 10,
    })) {
      expect(new Set(lines[kind]).size).toBe(size)
      expect(lines[kind].every((line) => line.trim().length > 0)).toBe(true)
    }
  }
})
it('avoids immediate repetitions across every choice and both random boundaries', () => {
  const random = vi.spyOn(Math, 'random')
  try {
    for (const value of [0, 0.99999]) {
      random.mockReturnValue(value)
      for (const size of [idleMoves.length, 10, 20, 50]) {
        for (let last = 0; last < size; last++) {
          const index = nextIndex(size, last)
          expect(index).not.toBe(last)
          expect(index).toBeGreaterThanOrEqual(0)
          expect(index).toBeLessThan(size)
        }
      }
    }
  } finally {
    random.mockRestore()
  }
})

it('keeps the caption above the AI entry without intercepting clicks', () => {
  const styles = document.createElement('style')
  styles.textContent = readFileSync('src/features/ai/ai.css', 'utf8')
  const fixture = document.createElement('div')
  fixture.innerHTML =
    '<span data-ai-mascot-slot style="transform: translateX(100px)"><span class="ai-mascot-caption">Thinking</span></span><button class="ai-footer-entry"></button>'
  document.head.append(styles)
  document.body.append(fixture)
  try {
    const slot = getComputedStyle(fixture.querySelector('[data-ai-mascot-slot]')!)
    const button = getComputedStyle(fixture.querySelector('.ai-footer-entry')!)
    const caption = getComputedStyle(fixture.querySelector('.ai-mascot-caption')!)
    expect(Number(slot.zIndex)).toBeGreaterThan(Number(button.zIndex))
    expect(caption.pointerEvents).toBe('none')
  } finally {
    styles.remove()
    fixture.remove()
  }
})
it('keeps update feedback live, restores click feedback and stops idle speech when hidden', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.useFakeTimers()
  const slot = document.createElement('span')
  slot.dataset.aiMascotSlot = ''
  document.body.append(slot)
  const shell = mountShellMascot(slot)
  const render = (state: UpdateState, progress = '', root = '/test') =>
    act(async () =>
      shell.render({ locale: 'en', root, update: { state, version: '1.2.3', progress } }),
    )
  const caption = () => slot.querySelector('.ai-mascot-caption')?.textContent
  const stop = publishMascotProject({
    root: '/test',
    available: true,
    busy: null,
    refreshing: false,
    refreshAndFetch: vi.fn(),
  })
  const toggle = vi.fn()
  window.addEventListener('gitgt:mascot-toggle', toggle)
  try {
    await render('available')
    expect(caption()).toContain('1.2.3')
    await render('downloading', '14%')
    expect(caption()).toContain('14%')
    await render('downloading', '62%')
    expect(caption()).toContain('62%')
    await render('downloaded')
    expect(caption()).toMatch(/download/i)
    await render('installing')
    expect(caption()).toMatch(/install/i)
    await render('error')
    expect(caption()).toMatch(/fail/i)
    await render('idle')
    const button = slot.querySelector('button')!
    const click = (detail: number) =>
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))
    await act(async () => {
      click(1)
      click(2)
      button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
      vi.advanceTimersByTime(250)
    })
    expect(toggle).not.toHaveBeenCalled()
    await act(async () => {
      button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      vi.advanceTimersByTime(630)
      button.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
      click(1)
      vi.advanceTimersByTime(250)
    })
    expect(toggle).not.toHaveBeenCalled()
    await act(async () => click(1))
    await render('idle', '', '/another')
    await act(async () => vi.advanceTimersByTime(250))
    expect(toggle).not.toHaveBeenCalled()
    await render('idle')
    await act(async () => {
      button.click()
    })
    expect(toggle).toHaveBeenCalledOnce()
    expect(caption()).toBeTruthy()
    await act(async () => vi.advanceTimersByTime(3500))
    expect(caption()).toBeUndefined()
    await act(async () => window.dispatchEvent(new Event('blur')))
    await act(async () => vi.advanceTimersByTime(200000))
    expect(caption()).toBeUndefined()
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => vi.advanceTimersByTime(39999))
    expect(caption()).toBeUndefined()
    await act(async () => vi.advanceTimersByTime(1))
    const first = caption()
    expect(first).toBeTruthy()
    await act(async () => vi.advanceTimersByTime(4000))
    expect(caption()).toBeUndefined()
    await act(async () => vi.advanceTimersByTime(36000))
    expect(caption()).toBeTruthy()
    expect(caption()).not.toBe(first)
    let clear!: () => void
    await act(async () => {
      clear = notify('Unlock filters to continue', 'info', { mascot: true })
    })
    expect(caption()).toBe('Unlock filters to continue')
    await act(async () => clear())
    expect(caption()).not.toBe('Unlock filters to continue')
    await render('downloading', '80%')
    await act(async () => vi.advanceTimersByTime(40000))
    expect(caption()).toContain('80%')
  } finally {
    await act(async () => shell.dispose())
    window.removeEventListener('gitgt:mascot-toggle', toggle)
    stop()
    slot.remove()
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('restarts the walking interval when AI activation interrupts an existing movement', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.useFakeTimers()
  const slot = document.createElement('span')
  slot.dataset.aiMascotSlot = ''
  document.body.append(slot)
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  Object.defineProperty(slot, 'animate', { value: animate })
  const shell = mountShellMascot(slot)
  try {
    await act(async () =>
      shell.render({
        locale: 'en',
        root: null,
        update: { state: 'idle', version: '', progress: '' },
      }),
    )
    await act(async () => {
      await vi.dynamicImportSettled()
    })
    expect(animate).toHaveBeenCalledOnce()
    await act(async () => vi.advanceTimersByTime(6999))
    window.dispatchEvent(new Event('gitgt:ai-activated'))
    expect(animate).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTime(2000))
    expect(animate).toHaveBeenCalledTimes(2)
    await act(async () => vi.advanceTimersByTime(5000))
    expect(animate).toHaveBeenCalledTimes(3)
  } finally {
    await act(async () => shell.dispose())
    slot.remove()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('keeps thinking visible until the last active AI task ends and resumes normal feedback', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.useFakeTimers()
  const project = '/thinking'
  const slot = document.createElement('span')
  slot.dataset.aiMascotSlot = ''
  document.body.append(slot)
  const shell = mountShellMascot(slot)
  const render = (root: string, state: UpdateState = 'idle') =>
    act(async () =>
      shell.render({ locale: 'en', root, update: { state, version: '', progress: '64%' } }),
    )
  const caption = () => slot.querySelector('.ai-mascot-caption')?.textContent
  const focus = (type: 'blur' | 'focus') => act(async () => window.dispatchEvent(new Event(type)))
  try {
    await render(project)
    await act(async () => vi.dynamicImportSettled())
    await act(async () => setAiBackground(project, 'draft', true))
    const thinking = caption()
    expect(thinking).toBeTruthy()
    await act(async () => {
      vi.advanceTimersByTime(60000)
      slot.querySelector('button')!.click()
    })
    expect(caption()).toBe(thinking)
    await render(project, 'downloading')
    expect(caption()).toBe(thinking)
    await focus('blur')
    expect(caption()).toBeUndefined()
    await focus('focus')
    expect(caption()).toBeTruthy()
    await render('/other')
    expect(caption()).toBeUndefined()
    await render(project)
    expect(caption()).toBeTruthy()
    await act(async () => {
      setAiForeground(project, 'chat', 'chat')
      setAiBackground(project, 'draft', false)
      vi.advanceTimersByTime(8000)
    })
    expect(caption()).toBeTruthy()
    await act(async () => {
      window.dispatchEvent(new CustomEvent('gitgt:operation-success', { detail: project }))
      setAiForeground(project, 'chat', null)
    })
    const success = caption()
    expect(success).toBeTruthy()
    expect(success).not.toBe(thinking)
    await act(async () => vi.advanceTimersByTime(3000))
    expect(caption()).toBeUndefined()
    await act(async () => setAiForeground(project, 'cancelled', 'chat'))
    expect(caption()).toBeTruthy()
    await act(async () => setAiForeground(project, 'cancelled', null))
    expect(caption()).toBeUndefined()
  } finally {
    await act(async () => shell.dispose())
    setAiForeground(project, 'cancelled', null)
    setAiForeground(project, 'chat', null)
    setAiBackground(project, 'draft', false)
    slot.remove()
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
