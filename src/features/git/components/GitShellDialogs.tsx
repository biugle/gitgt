import { useEffect, useRef, useState } from 'react'
import { useUi } from '../store/ui'
import { useT } from '../i18n'
import { Icon } from './Icon'
import { settingsButton, settingsInput } from './SettingsControls'
export function GitShellDialogs() {
  const confirm = useUi((s) => s.confirmReq),
    prompt = useUi((s) => s.promptReq),
    notice = useUi((s) => s.notice),
    request = prompt ?? confirm,
    t = useT()
  const ref = useRef<HTMLDivElement>(null),
    [value, setValue] = useState('')
  useEffect(() => {
    if (!request) return
    setValue(prompt?.value ?? '')
    ref.current?.querySelector<HTMLElement>('input,button')?.focus()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (prompt) useUi.getState().answerPrompt(null)
        else useUi.getState().answerConfirm(false)
      }
      if (event.key !== 'Tab') return
      const controls = Array.from(
          ref.current?.querySelectorAll<HTMLElement>('input,button:not(:disabled)') ?? [],
        ),
        first = controls[0],
        last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [request, prompt])
  return (
    <>
      {notice ? (
        <div
          role="status"
          className={`fixed bottom-10 left-1/2 z-[120] max-w-[80vw] -translate-x-1/2 rounded border border-line bg-panel px-4 py-2 text-xs ${notice.kind === 'error' ? 'text-danger' : 'text-fg'}`}
        >
          {notice.message}
        </div>
      ) : null}
      {request ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-6"
          data-shortcut-dialog
        >
          <div
            ref={ref}
            role="dialog"
            data-git-dialog
            aria-modal="true"
            aria-label={request.title}
            className="flex max-h-[80vh] w-[540px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
              <Icon
                name={request.danger ? 'alert-circle' : 'info'}
                size={16}
                className={request.danger ? 'text-danger' : 'text-accent'}
              />
              <h2 className="text-sm font-semibold min-w-0 truncate" title={request.title}>
                {request.title}
              </h2>
            </div>
            <div className="min-h-0 overflow-auto px-4 py-4">
              <p className="select-text whitespace-pre-wrap break-words text-sm">
                {request.message}
              </p>
              {prompt ? (
                <input
                  className={`${settingsInput} mt-3`}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder={prompt.placeholder}
                  aria-label={prompt.title}
                />
              ) : null}
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
              <button
                className={settingsButton}
                onClick={() =>
                  prompt
                    ? useUi.getState().answerPrompt(null)
                    : useUi.getState().answerConfirm(false)
                }
              >
                <span className="min-w-0 truncate" title={t('common.cancel')}>
                  {t('common.cancel')}
                </span>
              </button>
              <button
                className={`${settingsButton} ${request.danger ? 'text-danger' : 'text-accent'}`}
                onClick={() =>
                  prompt
                    ? useUi.getState().answerPrompt(value)
                    : useUi.getState().answerConfirm(true)
                }
              >
                <span
                  className="min-w-0 truncate"
                  title={request.confirmText ?? t('common.continue')}
                >
                  {request.confirmText ?? t('common.continue')}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
