import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { noticeDurationMs, type NoticeKind } from '../../../shared/notice'
import { copyText } from '../lib/clipboard'
import { useWorkspace } from '../store/workspace'

const colors = {
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-danger',
  info: 'text-accent',
} satisfies Partial<Record<NoticeKind, string>>
type Kind = keyof typeof colors
type Message = { message: string; kind: Kind }

/** A dialog owns its header message. Only a continuing task may outlive its dialog. */
export function useDialogNotice(root: string | null, fallback?: Message) {
  const [current, setCurrent] = useState<Message>()
  const owner = useRef<string | null | undefined>(root)
  const { viewGeneration } = useWorkspace.getState()
  const dismissNotice = useCallback(() => setCurrent(undefined), [])
  useLayoutEffect(() => {
    owner.current = root
    dismissNotice()
    return () => {
      owner.current = undefined
    }
  }, [root, viewGeneration, dismissNotice])
  useEffect(() => {
    if (!current) return
    const timer = window.setTimeout(() => {
      setCurrent((value) => (value === current ? undefined : value))
    }, noticeDurationMs)
    return () => window.clearTimeout(timer)
  }, [current])
  const showNotice = useCallback(
    (message: string, kind: Kind = 'info', afterClose?: (message: string, kind: Kind) => void) => {
      const workspace = useWorkspace.getState()
      if (
        root !== null &&
        (workspace.activeRootId !== root || workspace.viewGeneration !== viewGeneration)
      )
        return false
      if (owner.current !== root) {
        if (owner.current !== undefined || !afterClose) return false
        afterClose(message, kind)
      } else setCurrent({ message: message.slice(0, 4096), kind })
      return true
    },
    [root, viewGeneration],
  )
  const visible = current ?? fallback
  const notice = (
    <span className="relative min-w-0 flex-1 self-stretch">
      {visible && (
        <span
          role={visible.kind === 'error' ? 'alert' : 'status'}
          data-notice-kind={visible.kind}
          className={`absolute inset-x-2 top-1/2 -translate-y-1/2 truncate text-sm font-semibold ${colors[visible.kind]}`}
          title={visible.message}
        >
          {visible.message}
        </span>
      )}
    </span>
  )
  return { notice, showNotice, dismissNotice }
}

/** A late clipboard result must not replace feedback for a different item. */
export function useDialogCopy(
  feedback: (message: string, kind: 'success' | 'error') => void,
  item?: string,
) {
  const request = useRef(0)
  useLayoutEffect(
    () => () => {
      request.current++
    },
    [item],
  )
  return (text: string, label: string) => {
    const id = ++request.current
    void copyText(text, label, () => request.current === id, feedback)
  }
}
