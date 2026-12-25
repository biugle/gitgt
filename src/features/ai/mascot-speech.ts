import { useEffect, useRef, useState } from 'react'
import { translate } from '../../i18n'
import type { Locale } from '../../shared/locale'
import type { AiMascotState } from './AiMascot'

type Phrases = typeof import('./phrases/en').default
const catalogs = import.meta.glob<{ default: Phrases }>('./phrases/*.ts')
type Speech = keyof Phrases | 'sending' | 'working' | 'celebrate'
export const idleMoves = ['nod', 'stretch', 'hop', 'tilt', 'peek', 'sway', 'bounce', 'bow'] as const
export type Gesture = (typeof idleMoves)[number] | 'wave'

export function nextIndex(size: number, previous?: number) {
  if (size <= 1) return 0
  const count = previous === undefined || previous >= size ? size : size - 1
  const index = Math.floor(Math.random() * count)
  return previous !== undefined && index >= previous ? index + 1 : index
}

export function useMascotSpeech(
  locale: Locale,
  state: AiMascotState,
  foreground: boolean,
  reduced: boolean,
  clickId: number,
) {
  const [catalog, setCatalog] = useState<{ locale: Locale; lines: Phrases }>()
  const previous = useRef<Partial<Record<Speech, number>>>({})
  const lastMove = useRef<number | undefined>(undefined)
  const [reaction, setReaction] = useState<{ caption: string; gesture?: Gesture }>()
  const repeatClick = state === 'click' ? clickId : 0

  useEffect(() => {
    let current = true
    previous.current = {}
    void catalogs[`./phrases/${locale}.ts`]?.()
      .then(({ default: lines }) => {
        if (current) setCatalog({ locale, lines })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [locale])
  useEffect(() => {
    setReaction(undefined)
    if (!foreground || (state === 'idle' && reduced)) return
    let idleTimer: number
    let hideTimer: number
    const say = (kind: Speech) => {
      const lines =
        catalog?.locale === locale && kind in catalog.lines
          ? catalog.lines[kind as keyof Phrases]
          : undefined
      let caption: string
      if (lines?.length) {
        const index = nextIndex(lines.length, previous.current[kind])
        previous.current[kind] = index
        caption = lines[index]
      } else {
        const fallback = {
          click: '小美庆祝',
          idle: '小美陪伴',
          thinking: '小美思考',
          refresh: '小美处理',
          working: '小美处理',
          sending: '小美远端',
          success: '小美完成',
          error: '小美受阻',
          celebrate: '小美庆祝',
        } as const
        caption = translate(locale, fallback[kind])
      }
      if (caption.includes('{time}')) {
        const time = new Intl.DateTimeFormat(locale, {
          hour: 'numeric',
          minute: '2-digit',
        }).format()
        caption = caption.replace('{time}', time)
      }
      let gesture: Gesture | undefined
      if (kind === 'idle') {
        lastMove.current = nextIndex(idleMoves.length, lastMove.current)
        gesture = idleMoves[lastMove.current]
      } else if (kind === 'click') gesture = 'wave'
      setReaction({ caption, gesture })
      if (kind !== 'thinking')
        hideTimer = window.setTimeout(
          () => setReaction(undefined),
          kind === 'idle' ? 4000 : kind === 'click' ? 2400 : 1900,
        )
    }
    if (state === 'idle') idleTimer = window.setInterval(() => say('idle'), 40000)
    else say(state)
    return () => {
      window.clearInterval(idleTimer)
      window.clearTimeout(hideTimer)
    }
  }, [state, locale, foreground, reduced, catalog, repeatClick])
  return reaction
}
