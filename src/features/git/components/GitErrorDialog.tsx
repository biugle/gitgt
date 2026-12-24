import { useEffect } from 'react'
import { useUi } from '../store/ui'
import { useLocale, useT } from '../i18n'
import { copyText } from '../lib/clipboard'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'
import { GitCommandTranscript } from './GitCommandTranscript'
import { GitCommandRecordHeader } from './GitCommandRecordHeader'
import { blockEscapeDismissal } from './dialogBackdrop'
import { formatTimestamp } from '../../../shared/date-format'
import { useGit } from '../store/git'
import { canRetryStandaloneHookFailure } from '../lib/gitErrors'
import type { GitStatus } from '../lib/ipc'
import { useAiAvailable, aiLabel, openAi } from '../../ai/entry'

export function GitErrorDialog() {
  const t = useT()
  const locale = useLocale()
  const aiEnabled = useAiAvailable()
  const failure = useUi((s) => s.gitFailure)
  const close = useUi((s) => s.closeGitFailure)
  const status = useGit((s) => (failure?.root ? s.statuses[failure.root] : undefined))
  const busy = useGit((s) => s.busy)
  const continueOperation = useGit((s) => s.continueOperation)
  const abortOperation = useGit((s) => s.abortOperation)
  useEffect(() => {
    if (!failure) return
    const key = (event: KeyboardEvent) => {
      const { confirmReq, promptReq } = useUi.getState()
      if (event.key === 'Escape' && !confirmReq && !promptReq) blockEscapeDismissal(event)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [failure, close])
  if (!failure) return null
  const canRecoverOperation = (current: GitStatus | undefined) =>
    Boolean(
      !failure.standaloneOperation &&
      !failure.retryHookFailure &&
      !current?.error &&
      current?.isRepo &&
      current.operation &&
      !current.conflicts.length,
    )
  const canRetry = (current: GitStatus | undefined) =>
    Boolean(
      failure.hookFailure &&
      failure.retryHookFailure &&
      canRetryStandaloneHookFailure(current, failure.standaloneOperation),
    )
  const canReturn = canRecoverOperation(status)
  const canRetryHookFailure = canRetry(status)
  const returnFromOperation = async () => {
    const currentStatus = failure.root ? useGit.getState().statuses[failure.root] : undefined
    if (!failure.root || !canRecoverOperation(currentStatus)) return
    if (await abortOperation(failure.root, { skipConfirmation: true })) close()
  }
  const bypassHooksAndContinue = async () => {
    if (!failure.root || !failure.hookFailure) return
    const currentStatus = useGit.getState().statuses[failure.root]
    const continued = canRecoverOperation(currentStatus)
      ? await continueOperation(failure.root, currentStatus?.pendingMessage ?? '', {
          bypassHooks: true,
        })
      : canRetry(currentStatus)
        ? await failure.retryHookFailure?.()
        : false
    if (continued && useUi.getState().gitFailure === failure) close()
  }
  const text = [
    `${formatTimestamp(failure.startedAt, locale)} · ${failure.operation || t('git.error.title')} · ${t('git.commandHistory.failure')}`,
    failure.root,
    failure.command,
    failure.exitCode ? `${t('git.error.exit')}: ${failure.exitCode}` : '',
    failure.message,
  ]
    .filter(Boolean)
    .join('\n\n')
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 p-6"
      data-shortcut-dialog
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.error.title')}
        className="flex max-h-[80vh] w-[680px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
          <Icon name="alert-circle" size={16} className="text-danger" />
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={t('git.error.title')}>
            {t('git.error.title')}
          </h2>
          <button
            autoFocus
            onClick={close}
            aria-label={t('common.close')}
            className="shrink-0 rounded p-1 hover:bg-hover"
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="min-h-0 flex-1 select-text overflow-auto p-4">
          <GitCommandRecordHeader
            startedAt={failure.startedAt}
            operationType={failure.operation || undefined}
            command={failure.command || undefined}
            result="failure"
          />
          {failure.root ? (
            <p className="mt-2 break-all font-sans text-2xs text-muted" title={failure.root}>
              {failure.root}
            </p>
          ) : null}
          <GitCommandTranscript
            command={failure.command || undefined}
            stderr={failure.message}
            stderrTone="danger"
            outputLabel={t('git.commandHistory.output')}
            errorLabel={t('git.commandHistory.errors')}
            resultClassName="font-medium text-danger"
            result={
              <>
                <strong>{t('git.commandHistory.failure')}</strong>
                {failure.exitCode ? (
                  <span>
                    {t('git.error.exit')}: {failure.exitCode}
                  </span>
                ) : null}
              </>
            }
          />
          {failure.truncated ? (
            <p className="mt-2 font-sans text-xs text-warning">{t('git.error.truncated')}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          {aiEnabled && failure.root && (
            <button
              className={`${settingsButton} ai-accent`}
              onClick={() =>
                openAi(failure.root, {
                  label: aiLabel(locale, 'AI 修复错误'),
                  scope: { kind: 'error' },
                  prompt: `Analyze this Git failure, explain the cause, and propose safe recovery steps. Error: ${text.slice(0, 24000)}`,
                })
              }
            >
              <span className="ai-glyph" aria-hidden="true" />
              {aiLabel(locale, 'AI 修复错误')}
            </button>
          )}
          <button className={settingsButton} onClick={close}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
          <button
            className={settingsButton}
            onClick={() => void copyText(text, t('git.error.copy'))}
          >
            <span className="min-w-0 truncate" title={t('git.error.copy')}>
              {t('git.error.copy')}
            </span>
          </button>
          {failure.hookFailure && (canReturn || canRetryHookFailure) ? (
            <button
              className={`${settingsButton} text-danger`}
              disabled={Boolean(busy)}
              onClick={() => void bypassHooksAndContinue()}
              aria-label={t('git.error.bypassHooksContinue')}
              title={t('git.error.bypassHooksContinue')}
            >
              <span className="min-w-0 truncate" title={t('git.error.bypassHooksContinue')}>
                {t('git.error.bypassHooksContinue')}
              </span>
            </button>
          ) : null}
          {canReturn ? (
            <button
              className={`${settingsButton} text-danger`}
              disabled={Boolean(busy)}
              onClick={() => void returnFromOperation()}
              aria-label={t('git.error.returnOperation')}
              title={t('git.error.returnOperation')}
            >
              <span className="min-w-0 truncate" title={t('git.error.returnOperation')}>
                {t('git.error.returnOperation')}
              </span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
