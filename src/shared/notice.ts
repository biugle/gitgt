export type NoticeKind = 'success' | 'warning' | 'error' | 'info' | 'loading' | 'default'
export const noticeDurationMs = 4000
export type Notice = { id: number; message: string; kind: NoticeKind; mascot?: boolean }
type NoticeAction = { label: string; run: () => void; disabled?: boolean }
let sequence = 0
let current: Notice | null = null
// Keep a running operation reachable while a short message occupies the same title slot.
let task: { notice: Notice; action: NoticeAction } | null = null
export const currentNotice = () => current ?? task?.notice ?? null
export const currentNoticeAction = () => task?.action
function publish() {
  window.dispatchEvent(new CustomEvent('gitgt:notice', { detail: currentNotice() }))
}
export function clearNotice(id: number) {
  if (current?.id === id) current = null
  else if (task?.notice.id === id) task = null
  else return
  publish()
}
export function clearWindowNotices() {
  if (!current && !task) return
  current = null
  task = null
  publish()
}
/** One visible window-local message. Loading requires its owner's explicit cancellation. */
export function notify(
  message: string,
  kind: NoticeKind = 'default',
  options?: { mascot?: boolean; action?: NoticeAction },
): () => void {
  const notice = { id: ++sequence, message: message.slice(0, 4096), kind, mascot: options?.mascot }
  if (kind === 'loading' && options?.action) {
    current = null
    task = { notice, action: options.action }
  } else current = notice
  publish()
  return () => clearNotice(notice.id)
}
