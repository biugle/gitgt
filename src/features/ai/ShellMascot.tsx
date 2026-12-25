import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { isWindowForeground, observeWindowForeground } from '../../lib/application-visibility'
import { currentNotice } from '../../shared/notice'
import type { UpdateStatus } from '../../lib/api'
import { translate } from '../../i18n'
import { repositoryText } from '../../repository-copy'
import { useMascotSpeech } from './mascot-speech'
import type { Locale } from '../../shared/locale'
import { AiMascot, useMotionReduced, type AiMascotState } from './AiMascot'
import { useAiBusy } from './entry'
import { currentMascotProject, MASCOT_PROJECT_EVENT } from './mascot-project'
import { playAiFrameSweep, mascotHop, motionReduced } from './motion'
import './ai.css'

type Props = {
  locale: Locale
  root: string | null
  update: Pick<UpdateStatus, 'state' | 'version' | 'progress'>
}

function subscribe(callback: () => void) {
  window.addEventListener(MASCOT_PROJECT_EVENT, callback)
  window.addEventListener('gitgt:notice', callback)
  return () => {
    window.removeEventListener(MASCOT_PROJECT_EVENT, callback)
    window.removeEventListener('gitgt:notice', callback)
  }
}

function updateMessage(locale: Locale, update: Props['update']) {
  switch (update.state) {
    case 'checking':
      return translate(locale, '正在检查更新')
    case 'downloading':
      return translate(locale, '正在下载', { progress: update.progress })
    case 'installing':
      return translate(locale, '正在安装更新')
    case 'available':
      return translate(locale, '发现新版本', { version: update.version })
    case 'downloaded':
      return repositoryText(locale, '更新已下载')
    case 'error':
      return translate(locale, '更新失败')
    default:
      return undefined
  }
}

function ShellMascot({ locale, root, update }: Props) {
  const activeProject = useSyncExternalStore(subscribe, currentMascotProject)
  const notice = useSyncExternalStore(subscribe, currentNotice)
  const project = root === activeProject?.root ? activeProject : null
  const aiBusy = useAiBusy(root ?? '')
  const [pose, setPose] = useState<AiMascotState>('idle')
  const [clickId, setClickId] = useState(0)
  const reaction = useRef<number | undefined>(undefined)
  const [updateNotice, setUpdateNotice] = useState(false)
  const updating =
    update.state === 'checking' || update.state === 'downloading' || update.state === 'installing'
  useEffect(() => {
    const announce =
      update.state === 'available' || update.state === 'downloaded' || update.state === 'error'
    setUpdateNotice(announce)
    if (!announce) return
    const timer = window.setTimeout(() => setUpdateNotice(false), 4000)
    return () => window.clearTimeout(timer)
  }, [update.state, update.version])
  const state: AiMascotState = aiBusy
    ? 'thinking'
    : notice?.kind === 'error'
      ? 'error'
      : project?.busy && ['push', 'pull', 'fetch'].includes(project.busy)
        ? 'sending'
        : project?.busy === 'commit'
          ? 'working'
          : project?.refreshing
            ? 'refresh'
            : project?.busy || notice?.kind === 'loading'
              ? 'working'
              : notice?.kind === 'success'
                ? 'success'
                : pose
  useEffect(() => {
    setPose('idle')
    return () => window.clearTimeout(reaction.current)
  }, [root])
  const react = useCallback((next: AiMascotState) => {
    window.clearTimeout(reaction.current)
    setPose(next)
    reaction.current = window.setTimeout(() => setPose('idle'), next === 'click' ? 2400 : 1900)
  }, [])
  const [foreground, setForeground] = useState(isWindowForeground)
  const reduced = useMotionReduced()
  useEffect(() => observeWindowForeground(setForeground), [])
  useEffect(() => {
    const result = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== root || !root) return
      react(event.type === 'gitgt:operation-success' ? 'success' : 'error')
    }
    window.addEventListener('gitgt:operation-success', result)
    window.addEventListener('gitgt:operation-error', result)
    return () => {
      window.removeEventListener('gitgt:operation-success', result)
      window.removeEventListener('gitgt:operation-error', result)
    }
  }, [root, react])
  const showUpdate = foreground && !aiBusy && (updating || updateNotice)
  const updateCaption = showUpdate ? updateMessage(locale, update) : undefined
  const updatePose = update.state === 'error' ? 'error' : updating ? 'working' : 'celebrate'
  const feedback = !aiBusy && pose === 'click' ? 'click' : state
  const hint = foreground && !aiBusy && notice?.mascot ? notice.message : undefined
  const speech = useMascotSpeech(
    locale,
    feedback,
    foreground && !showUpdate && !hint,
    reduced,
    clickId,
  )
  return (
    <AiMascot
      caption={showUpdate ? updateCaption : (hint ?? speech?.caption)}
      gesture={speech?.gesture}
      clickId={clickId}
      projectRoot={root}
      state={showUpdate ? updatePose : feedback}
      locale={locale}
      activeMotion
      onActivate={() => {
        setClickId((value) => value + 1)
        react('click')
        if (project?.available && currentMascotProject() === project) {
          window.dispatchEvent(new CustomEvent('gitgt:mascot-toggle', { detail: project.root }))
        }
      }}
      onLongPress={() => {
        react('celebrate')
        playAiFrameSweep()
      }}
      onDoubleClick={() => {
        if (project && !project.available && currentMascotProject() === project)
          project.refreshAndFetch()
      }}
    />
  )
}

export function mountShellMascot(slot: HTMLElement) {
  const root = createRoot(slot)
  let exit: Animation | undefined
  return {
    render: (props: Props) => {
      exit?.cancel()
      exit = undefined
      slot.removeAttribute('data-exiting')
      slot.inert = false
      root.render(<ShellMascot {...props} />)
    },
    leave: (done: () => void) => {
      if (exit) return
      if (motionReduced() || !isWindowForeground() || !slot.animate) return done()
      slot.setAttribute('data-exiting', '')
      slot.inert = true
      const box = slot.getBoundingClientRect()
      const current =
        box.left - slot.offsetLeft - (slot.offsetParent?.getBoundingClientRect().left ?? 0)
      const center = current + window.innerWidth / 2 - box.left - box.width / 2
      for (const animation of slot.getAnimations?.() ?? []) animation.cancel()
      exit = slot.animate(mascotHop(center, current, true), {
        duration: 1550,
        direction: 'reverse',
        easing: 'linear',
        fill: 'forwards',
      })
      const leaving = exit
      void leaving.finished.then(
        () => {
          if (exit === leaving) done()
        },
        () => {},
      )
    },
    dispose: () => {
      exit?.cancel()
      root.unmount()
    },
  }
}
