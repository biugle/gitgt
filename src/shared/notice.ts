export type NoticeKind = 'success' | 'warning' | 'error' | 'info' | 'loading' | 'default'
export type Notice = { id: number; message: string; kind: NoticeKind; mascot?: boolean }
let sequence = 0
let current: Notice | null = null
export const currentNotice = () => current
export function clearNotice(id: number) {
  if (current?.id !== id) return
  current = null
  window.dispatchEvent(new CustomEvent('gitgt:notice', { detail: null }))
}
/** One window-local message. Loading requires its owner's explicit cancellation. */
export function notify(
  message: string,
  kind: NoticeKind = 'default',
  options?: { mascot: boolean },
): () => void {
  const notice = { id: ++sequence, message: message.slice(0, 4096), kind, ...options }
  current = notice
  window.dispatchEvent(new CustomEvent('gitgt:notice', { detail: notice }))
  return () => clearNotice(notice.id)
}
