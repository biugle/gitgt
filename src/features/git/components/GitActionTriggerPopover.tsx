import { createLayoutObserver } from '../../../shared/layout-observer'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { positionPopup } from '../../../shared/popup'
import { useT } from '../i18n'
import type { GitAction, GitActionTriggerCondition } from '../lib/ipc'
import { gitActionTriggerConditionMessageKey } from '../lib/gitActionTriggers'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'

export type GitActionTriggerPrompt = {
  id: string
  action: GitAction
  condition: GitActionTriggerCondition
  branches: string[]
  showOutput: boolean
  deadline: number
}

/** Nonmodal by design: only the prompt queue's timeout or explicit buttons dismiss it. */
export function GitActionTriggerPopover({
  prompt,
  anchor,
  onRun,
  onCancel,
}: {
  prompt: GitActionTriggerPrompt
  anchor: HTMLElement | null
  onRun: () => void
  onCancel: () => void
}) {
  const t = useT()
  const popover = useRef<HTMLDivElement>(null)
  const [arrow, setArrow] = useState({
    visible: false,
    side: 'below' as 'above' | 'below',
    left: 14,
  })

  useLayoutEffect(() => {
    const node = popover.current
    if (!node) return
    const place = () => {
      const bounds = anchor?.isConnected ? anchor.getBoundingClientRect() : undefined
      const shiftedAnchor = bounds
        ? {
            left: bounds.left,
            right: bounds.right,
            top: bounds.top - 2,
            bottom: bounds.bottom - 2,
          }
        : undefined
      positionPopup(node, { x: Math.max(8, window.innerWidth - 360), y: 8 }, shiftedAnchor, 'end')
      const popupBounds = node.getBoundingClientRect()
      const side = node.dataset.side === 'above' ? 'above' : 'below'
      const left = bounds
        ? Math.max(
            14,
            Math.min(bounds.left + bounds.width / 2 - popupBounds.left, popupBounds.width - 14),
          )
        : 14
      setArrow((current) =>
        current.visible === Boolean(bounds) &&
        current.side === side &&
        Math.abs(current.left - left) < 0.5
          ? current
          : { visible: Boolean(bounds), side, left },
      )
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : createLayoutObserver(place)
    observer?.observe(node)
    if (anchor) observer?.observe(anchor)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [anchor])

  const branchLabel = prompt.branches.join(', ')
  const message = t('git.actions.trigger.prompt', {
    condition: t(gitActionTriggerConditionMessageKey(prompt.condition)),
    branch: branchLabel,
    name: prompt.action.name,
  })

  return createPortal(
    <div
      ref={popover}
      role="dialog"
      aria-modal="false"
      aria-live="polite"
      aria-label={t('git.actions.trigger.promptTitle')}
      aria-describedby="git-action-trigger-message"
      className="fixed z-[85] w-[340px] max-w-[calc(100vw-16px)] rounded-popup border border-line bg-panel p-3 shadow-popup"
      data-git-action-trigger-prompt
    >
      {arrow.visible ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute h-2.5 w-2.5 rotate-45 border border-line bg-panel ${arrow.side === 'above' ? 'bottom-[-5px] border-l-0 border-t-0' : 'top-[-5px] border-b-0 border-r-0'}`}
          data-git-action-trigger-arrow
          style={{ left: arrow.left }}
        />
      ) : null}
      <div className="flex items-center gap-2 text-sm font-medium text-fg">
        <Icon name="play" size={14} className="shrink-0 text-accent" />
        <span className="min-w-0 truncate" data-tip={prompt.action.name} title={prompt.action.name}>
          {prompt.action.name}
        </span>
      </div>
      <p
        id="git-action-trigger-message"
        className="mt-2 break-words text-xs text-muted"
        title={message}
      >
        {message}
      </p>
      <div className="mt-3 flex items-center justify-end gap-2">
        <span className="mr-auto text-2xs text-muted">
          {t('git.actions.trigger.promptExpires')}
        </span>
        <button type="button" className={`${settingsButton} cursor-pointer`} onClick={onCancel}>
          {t('git.actions.trigger.cancel')}
        </button>
        <button
          type="button"
          className={`${settingsButton} git-button-primary cursor-pointer`}
          onClick={onRun}
        >
          {t('git.actions.trigger.run')}
        </button>
      </div>
    </div>,
    document.body,
  )
}
