import { cycleDialogTab } from './useDialogDismiss'
import { isCompositionKey } from '../../../shared/keyboard'
import { useEffect, useRef, type ReactNode, type Ref } from 'react'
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
  headerActions,
  headerNotice,
  closeButtonRef,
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
  headerActions?: ReactNode
  headerNotice?: ReactNode
  closeButtonRef?: Ref<HTMLButtonElement>
  footer?: ReactNode
  fill?: boolean
  scroll?: boolean
  size?: 'default' | 'list'
}) {
  const t = useT(),
    dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    // Starting on the first mode would suggest it is selected even when another mode is active.
    if (headerActions) dialog.current?.focus({ preventScroll: true })
    else dialog.current?.querySelector<HTMLElement>('button')?.focus()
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
        tabIndex={-1}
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
          if (isCompositionKey(event.nativeEvent)) return
          if (useUi.getState().confirmReq || document.querySelector('[data-context-menu]')) return
          if (event.key === 'Escape' && !busy) {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }
          if (event.key === 'Tab') cycleDialogTab(event, dialog.current)
        }}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3">
          <h2
            className={`min-w-0 truncate font-semibold ${headerNotice ? 'max-w-[50%]' : 'flex-1'}`}
            title={title}
          >
            {title}
          </h2>
          {headerNotice}
          {headerActions}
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
          <button ref={closeButtonRef} disabled={busy} className={settingsButton} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
        </footer>
      </div>
    </div>
  )
}
