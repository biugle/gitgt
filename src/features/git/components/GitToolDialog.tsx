import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '../i18n'
import { useUi } from '../store/ui'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'
import { dismissOnBackdrop } from './dialogBackdrop'

/** Transient tools share modal geometry and native keyboard conventions. */
export function GitToolDialog({
  title,
  children,
  onClose,
  busy = false,
  wide = false,
  footer,
  fill = false,
  scroll = true,
  size = 'default',
}: {
  title: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
  wide?: boolean
  footer?: ReactNode
  fill?: boolean
  scroll?: boolean
  size?: 'default' | 'list'
}) {
  const t = useT(),
    dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLElement>('button')?.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      onMouseDown={(event) =>
        dismissOnBackdrop(
          event,
          onClose,
          !busy && !useUi.getState().confirmReq && !useUi.getState().promptReq,
        )
      }
    >
      <div
        ref={dialog}
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85vh] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
        style={{
          width: wide ? 960 : size === 'list' ? 760 : 620,
          height: fill ? '85vh' : size === 'list' ? 540 : undefined,
        }}
        onKeyDown={(event) => {
          if (useUi.getState().confirmReq || document.querySelector('[data-context-menu]')) return
          if (event.key === 'Escape' && !busy) {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }
          if (event.key !== 'Tab') return
          const nodes = [
            ...(dialog.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
            ) ?? []),
          ].filter((node) => node.getClientRects().length)
          const first = nodes[0],
            last = nodes.at(-1)
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last?.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first?.focus()
          }
        }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
          <h2 className="min-w-0 flex-1 truncate font-semibold" title={title}>
            {title}
          </h2>
          <button
            disabled={busy}
            onClick={onClose}
            className="shrink-0 rounded p-1 hover:bg-hover"
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </header>
        <div
          className={`flex min-h-0 flex-1 flex-col ${scroll ? 'overflow-auto' : 'overflow-hidden'} p-4 text-xs gap-3`}
        >
          {children}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">
          {footer}
          <button disabled={busy} className={settingsButton} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
        </footer>
      </div>
    </div>
  )
}
