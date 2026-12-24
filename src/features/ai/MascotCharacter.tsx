import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  CAST_IDS,
  CharacterMark,
  CharacterMarkMirror,
  castMember,
  FACE_STYLES,
  loadTheme,
  themeLook,
  type CharacterMarkProps,
} from '@aora-bot/react'
import '@aora-bot/react/styles.css'

function seasonalTheme(now = new Date()) {
  const month = now.getMonth() + 1
  const date = month * 100 + now.getDate()
  if (date >= 1220 && date <= 1227) return 'christmas'
  if (date === 214) return 'valentine'
  if (date >= 1028 && date <= 1031) return 'halloween'
  const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', {
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now)
  const lunarMonth = lunar.find(({ type }) => type === 'month')?.value
  const lunarDay = Number(lunar.find(({ type }) => type === 'day')?.value)
  if (lunarMonth === '1' && lunarDay <= 7) return 'spring-festival'
  if (lunarMonth === '8' && lunarDay >= 14 && lunarDay <= 16) return 'mid-autumn'
  if (month >= 6 && month <= 8) return 'summer'
  return null
}

const sourceId = 'gitgt-meimei'
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

type Props = {
  look: number
  state: CharacterMarkProps['state']
  compact: boolean
  paused: boolean
  arrived: () => void
}

type Theme = Awaited<ReturnType<typeof loadTheme>>
let portrait: Pick<Props, 'state' | 'look'> & { theme?: Theme } = { state: 'idle', look: 0 }

export function selectCast<T>(look: number, seasonal: readonly T[], regular: readonly T[]) {
  // A holiday gets twice the weight of the entire ordinary cast, regardless of its size.
  const festive = seasonal.length > 0 && look % 3 !== 2
  const pool = festive ? seasonal : regular
  const index = seasonal.length
    ? Math.floor(look / 3) * (festive ? 2 : 1) + (festive ? look % 3 : 0)
    : look
  return { preset: pool[index % pool.length], festive }
}

export default function MascotCharacter({ look, state, compact, paused, arrived }: Props) {
  const mirror = useSyncExternalStore(subscribe, () => portrait)
  const [localTheme, setTheme] = useState<Theme>()
  useEffect(() => {
    if (compact) return
    portrait = { look, state, theme: localTheme }
    listeners.forEach((notify) => notify())
  }, [compact, look, state, localTheme])
  const appearanceState = compact ? mirror : { look, state }
  const theme = compact ? mirror.theme : localTheme
  useEffect(() => {
    if (compact) return
    let alive = true
    let timer: number
    const update = () => {
      const now = new Date()
      timer = window.setTimeout(
        update,
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime(),
      )
      let selected: string | null = null
      try {
        selected = seasonalTheme()
      } catch {
        // Older ICU builds can lack an optional calendar.
      }
      setTheme(undefined)
      if (selected)
        void loadTheme(selected)
          .then((value) => {
            if (alive) setTheme(value)
          })
          .catch(() => {})
    }
    update()
    return () => {
      window.clearTimeout(timer)
      alive = false
    }
  }, [compact])
  useEffect(() => arrived(), [arrived])
  const { preset, festive } = selectCast(appearanceState.look, theme?.cast ?? [], CAST_IDS)
  const seasonal = festive && theme ? themeLook(theme, preset) : undefined
  const member = castMember(preset)
  const appearance = {
    color: seasonal?.color ?? member?.color,
    face: seasonal?.face ?? FACE_STYLES[appearanceState.look % FACE_STYLES.length],
    nose: seasonal?.nose ?? member?.nose,
    styleId: seasonal?.style,
    variant: seasonal?.variant,
    state: appearanceState.state,
    sourceId,
    className: 'ai-mascot-portrait',
  }
  if (compact) return <CharacterMarkMirror {...appearance} sizePx={23} />
  return (
    <CharacterMark
      {...appearance}
      sizePx={25}
      preset={seasonal ? undefined : preset}
      shape={seasonal?.shape}
      antics={!paused}
      paused={paused}
      followPointer={!paused && !compact}
      entryEffects={!paused && !compact}
      autoPause
    />
  )
}
