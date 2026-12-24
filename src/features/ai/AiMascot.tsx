import { createLayoutObserver } from '../../shared/layout-observer'
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import { translate } from '../../i18n'
import type { Locale } from '../../shared/locale'
import type { Gesture } from './mascot-speech'
import { mascotHop, motionReduced } from './motion'

const Character = lazy(() => import('./MascotCharacter'))
const fallback = (
  <span className="ai-mascot-fallback" aria-hidden="true">
    ✦
  </span>
)

class MascotBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? fallback : this.props.children
  }
}

export type AiMascotState =
  | 'idle'
  | 'click'
  | 'refresh'
  | 'thinking'
  | 'success'
  | 'error'
  | 'working'
  | 'sending'
  | 'celebrate'

const expression = {
  idle: 'idle',
  click: 'happy',
  refresh: 'working',
  thinking: 'thinking',
  success: 'happy',
  error: 'confused',
  working: 'working',
  sending: 'sending',
  celebrate: 'celebrate',
} as const

export function useMotionReduced() {
  const [reduced, setReduced] = useState(motionReduced)
  useEffect(() => {
    const sync = () => setReduced(motionReduced())
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    query?.addEventListener?.('change', sync)
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-reduce-motion'],
    })
    return () => {
      query?.removeEventListener?.('change', sync)
      observer.disconnect()
    }
  }, [])
  return reduced
}

export function AiMascot({
  state = 'idle',
  locale,
  onActivate,
  onDoubleClick,
  onLongPress,
  caption,
  gesture,
  clickId,
  projectRoot,
  activeMotion = false,
  interactive = true,
  compact = false,
}: {
  state?: AiMascotState
  locale: string
  onActivate?: () => void
  onDoubleClick?: () => void
  onLongPress?: () => void
  caption?: string
  gesture?: Gesture
  clickId?: number
  projectRoot?: string | null
  activeMotion?: boolean
  interactive?: boolean
  compact?: boolean
}) {
  const [look, setLook] = useState(() => Math.floor(Math.random() * 96))
  const [ready, setReady] = useState(false)
  const [foreground, setForeground] = useState(isWindowForeground)
  const reduced = useMotionReduced()
  const anchor = useRef<HTMLSpanElement>(null)
  const position = useRef(0)
  const figure = useRef<HTMLSpanElement>(null)
  const press = useRef<number | undefined>(undefined)
  const click = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const introduced = useRef(false)
  const moving = useRef<Animation | undefined>(undefined)
  const swapping = useRef<Animation | undefined>(undefined)
  const label = translate(locale as Locale, '小美')
  useEffect(
    () => (activeMotion ? observeWindowForeground(setForeground) : undefined),
    [activeMotion],
  )
  const arrived = useCallback(() => setReady(true), [])
  const animated = foreground && !reduced && ready
  const vary = useCallback(() => {
    const step = 1 + Math.floor(Math.random() * 97)
    setLook((value) => value + step)
    swapping.current?.cancel()
    if (animated)
      swapping.current = figure.current?.animate?.(
        [
          { transform: 'scale(0.82, 1.12)' },
          { transform: 'scale(1.13, 0.94)', offset: 0.62 },
          { transform: 'scale(1)' },
        ],
        { duration: 360, easing: 'ease-out' },
      )
  }, [animated])
  useEffect(() => {
    const slot = anchor.current?.closest<HTMLElement>('[data-ai-mascot-slot]')
    if (!activeMotion || !slot) return
    let bar: Element | null = null
    const bounds = () => {
      const left = slot.offsetLeft + (slot.offsetParent?.getBoundingClientRect().left ?? 0)
      const obstacles = slot
        .closest('.statusbar')
        ?.querySelectorAll('.statusbar-right, [data-install-update]:not([hidden])')
      const right = Math.min(
        window.innerWidth,
        ...Array.from(obstacles ?? [], (node) => node.getBoundingClientRect().left),
      )
      return { left, room: Math.max(0, right - left - slot.offsetWidth - 12) }
    }
    const alignCaption = (left: number) => {
      const remaining = window.innerWidth - left - position.current
      slot.style.setProperty('--mascot-caption-offset', `${Math.min(0, remaining - 190)}px`)
    }
    const place = (x: number) => {
      moving.current?.cancel()
      position.current = x
      alignCaption(bounds().left)
      slot.style.transform = `translateX(${x}px)`
    }
    const hop = (from: number, to: number, entrance: boolean) => {
      const frames = mascotHop(from, to, entrance)
      const replay = entrance && introduced.current
      // Join the current pose before the next entrance, even mid-hop.
      if (replay) {
        const pose = getComputedStyle(slot)
        for (const frame of frames) {
          frame.offset = 0.22 + frame.offset * 0.78
          frame.opacity = 1
        }
        frames.unshift({ transform: pose.transform, opacity: Number(pose.opacity), offset: 0 })
      }
      place(to)
      moving.current = slot.animate?.(frames, {
        duration: replay ? 1980 : entrance ? 1550 : 1250,
        easing: 'linear',
      })
    }
    const enter = () => {
      if (!animated || slot.hasAttribute('data-exiting')) return
      const { left, room } = bounds()
      const center = Math.min(
        room,
        Math.max(0, window.innerWidth / 2 - left - slot.offsetWidth / 2),
      )
      hop(center, 0, true)
      introduced.current = true
      schedule()
    }
    if (reduced) introduced.current = true
    window.addEventListener('gitgt:ai-activated', enter)
    const resize = () => {
      const { left, room } = bounds()
      if (position.current > room) place(room)
      else alignCaption(left)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : createLayoutObserver(resize)
    const observeBar = () => {
      const current = slot.closest('.statusbar')
      if (bar !== current) {
        observer?.disconnect()
        bar = current
        if (bar) {
          observer?.observe(bar)
          for (const node of bar.querySelectorAll(
            '.statusbar-right, #save-status, [data-install-update]',
          ))
            observer?.observe(node)
        }
      }
      resize()
    }
    window.addEventListener('gitgt:rendered', observeBar)
    observeBar()
    let timer: number
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(
        () => {
          if (
            !slot.matches(':hover') &&
            !slot.querySelector(':focus-visible') &&
            !slot.hasAttribute('data-exiting')
          ) {
            const { room } = bounds()
            if (room >= 32) {
              const target = Math.random() * room
              const to =
                Math.abs(target - position.current) >= 24
                  ? target
                  : position.current > room / 2
                    ? 0
                    : room
              hop(position.current, to, false)
            }
          }
          schedule()
        },
        7000 + Math.random() * 6000,
      )
    }
    if (!introduced.current) enter()
    else if (animated) schedule()
    return () => {
      window.removeEventListener('gitgt:ai-activated', enter)
      window.removeEventListener('gitgt:rendered', observeBar)
      observer?.disconnect()
      window.clearTimeout(timer)
      moving.current?.cancel()
    }
  }, [activeMotion, animated, reduced])
  useEffect(() => {
    if (!activeMotion || !animated) return
    const timer = window.setInterval(vary, 30000)
    return () => {
      window.clearInterval(timer)
      swapping.current?.cancel()
    }
  }, [activeMotion, animated, vary])
  useEffect(() => {
    if (activeMotion && state !== 'idle' && state !== 'click' && animated) vary()
  }, [activeMotion, state, animated, vary])
  useEffect(() => {
    if (animated) return
    moving.current?.cancel()
    swapping.current?.cancel()
    if (!foreground) {
      window.clearTimeout(press.current)
      window.clearTimeout(click.current)
    }
  }, [animated, foreground])
  useEffect(
    () => () => {
      window.clearTimeout(press.current)
      window.clearTimeout(click.current)
      held.current = false
    },
    [projectRoot],
  )
  useEffect(() => {
    if (!clickId || !animated) return
    const action = figure.current?.animate?.(
      [
        { transform: 'scale(1.05, 0.9)' },
        { transform: 'translateY(-7px) scale(0.94, 1.12)', offset: 0.4 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'ease-out' },
    )
    return () => action?.cancel()
  }, [clickId, animated])
  const finishPress = () => {
    window.clearTimeout(press.current)
    if (moving.current?.playState === 'paused') moving.current.play()
  }
  const content = (
    <span
      className="ai-mascot-travel"
      data-gesture={animated ? gesture : undefined}
      aria-hidden="true"
    >
      <span ref={figure} className="ai-mascot-look">
        <MascotBoundary>
          <Suspense fallback={fallback}>
            <Character
              look={look}
              state={expression[state]}
              compact={compact}
              paused={reduced || !foreground}
              arrived={arrived}
            />
          </Suspense>
        </MascotBoundary>
      </span>
    </span>
  )
  return (
    <span ref={anchor} className={`ai-mascot-wrap ${compact ? 'ai-mascot-wrap--compact' : ''}`}>
      {caption && (
        <span className="ai-mascot-caption" aria-hidden="true">
          {caption}
        </span>
      )}
      {interactive ? (
        <button
          type="button"
          className="ai-mascot"
          aria-label={label}
          data-tip={label}
          onPointerDown={(event) => {
            if (event.button !== 0 || !onLongPress) return
            if (event.detail > 1) window.clearTimeout(click.current)
            if (moving.current?.playState === 'running') moving.current.pause()
            held.current = false
            window.clearTimeout(press.current)
            press.current = window.setTimeout(() => {
              held.current = true
              window.clearTimeout(click.current)
              onLongPress()
            }, 620)
          }}
          onPointerUp={finishPress}
          onPointerCancel={finishPress}
          onPointerLeave={finishPress}
          onClick={(event) => {
            if (held.current) {
              held.current = false
              return
            }
            if (!event.detail) onActivate?.()
            else if (event.detail === 1)
              click.current = window.setTimeout(() => {
                if (!anchor.current?.closest('[data-exiting]')) onActivate?.()
              }, 240)
          }}
          onDoubleClick={() => {
            window.clearTimeout(click.current)
            vary()
            onDoubleClick?.()
          }}
        >
          {content}
        </button>
      ) : (
        <span className="ai-mascot ai-mascot--static" aria-label={label}>
          {content}
        </span>
      )}
    </span>
  )
}
