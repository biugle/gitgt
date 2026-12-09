import { useEffect, useRef, useState } from 'react'
import { useUi } from '../store/ui'
import { useT } from '../i18n'
import { Icon } from './Icon'
import { settingsButton, settingsInput } from './SettingsControls'
import { dismissOnBackdrop } from './dialogBackdrop'
import { EmphasizedText } from './EmphasizedText'
import { Checkbox } from './Checkbox'
export function GitShellDialogs() {
  const confirm = useUi((s) => s.confirmReq),
    prompt = useUi((s) => s.promptReq),
    confirmChoiceChecked = useUi((s) => s.confirmChoiceChecked),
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
      {request ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-6"
          data-shortcut-dialog
          onMouseDown={(event) =>
            dismissOnBackdrop(event, () => {
              if (prompt) useUi.getState().answerPrompt(null)
              else useUi.getState().answerConfirm(false)
            })
          }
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
            <div
              className={`min-h-0 flex-1 px-4 py-4 ${request.details?.length ? 'flex flex-col overflow-hidden' : 'overflow-auto'}`}
            >
              <p className="select-text whitespace-pre-wrap break-words text-sm">
                <EmphasizedText text={request.message} emphasis={request.emphasis ?? []} />
              </p>
              {request.details?.length ? (
                <div
                  role="list"
                  aria-label={request.title}
                  className="mt-3 min-h-0 max-h-[34vh] flex-1 overflow-y-auto rounded border border-line-soft bg-bg/50 px-3 py-2"
                >
                  {request.details.map((detail, index) => (
                    <div
                      role="listitem"
                      key={`${detail}:${index}`}
                      className="break-all py-0.5 text-sm font-semibold text-warning"
                    >
                      {detail}
                    </div>
                  ))}
                </div>
              ) : null}
              {confirm && confirm.choice ? (
                <label
                  className={`mt-3 flex shrink-0 cursor-pointer items-center gap-2 text-sm font-medium ${confirm.choice.disabled ? 'cursor-not-allowed text-muted' : 'text-danger'}`}
                >
                  <Checkbox
                    label={confirm.choice.label}
                    checked={confirmChoiceChecked}
                    disabled={confirm.choice.disabled}
                    onChange={(checked) => useUi.getState().setConfirmChoiceChecked(checked)}
                  />
                  {confirm.choice.label}
                </label>
              ) : null}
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
                disabled={Boolean(confirm?.choice?.required && !confirmChoiceChecked)}
                onClick={() =>
                  prompt
                    ? useUi.getState().answerPrompt(value)
                    : useUi.getState().answerConfirm(true)
                }
              >
                <span
                  className="min-w-0 truncate"
                  title={
                    request.confirmText ?? (request.danger ? request.title : t('common.continue'))
                  }
                >
                  {request.confirmText ?? (request.danger ? request.title : t('common.continue'))}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
