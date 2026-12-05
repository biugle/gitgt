import { sanitizeGitText } from '../../../lib/redact'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorCode, errorText, type GitRepairPreview } from '../lib/ipc'
import { useT } from '../i18n'
import { useUi } from '../store/ui'
import { branchMutation } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'
import { Checkbox } from './Checkbox'
import { dismissOnBackdrop } from './dialogBackdrop'
export function GitRepairDialog({ root, onClose }: { root: string; onClose: () => void }) {
  const t = useT()
  const [data, setData] = useState<GitRepairPreview | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [reading, setReading] = useState(false),
    [running, setRunning] = useState(false)
  const [sync, setSync] = useState(true),
    [reset, setReset] = useState(false)
  const request = useRef(''),
    alive = useRef(true)
  const scan = useCallback(async () => {
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    const id = `repair:${crypto.randomUUID()}`
    request.current = id
    setReading(true)
    try {
      const preview = await api.gitRepairPreview(root, id)
      if (request.current !== id) return
      setData(preview)
      setSelected(
        new Set(preview.locks.filter((lock) => lock.eligible).map((lock) => lock.fingerprint)),
      )
    } catch (error) {
      if (request.current === id && errorCode(error) !== 'git.readCancelled')
        reportGitError(error, root, t('git.repair.title'))
    } finally {
      if (request.current === id) {
        request.current = ''
        setReading(false)
      }
    }
  }, [root, t])
  useEffect(() => {
    alive.current = true
    void scan()
    return () => {
      alive.current = false
      if (request.current) void api.gitCancelRead(request.current).catch(() => {})
      request.current = ''
    }
  }, [scan])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !running && !useUi.getState().confirmReq) {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [running, onClose])
  const apply = async () => {
    if (!data || running || reading) return
    const target = reset ? data.resetPreview?.branch : data.target
    const targetHead = reset ? data.resetPreview?.target : data.targetHead
    if (!target || !targetHead) return
    const names = data.locks
      .filter((lock) => selected.has(lock.fingerprint))
      .map((lock) => lock.path)
    if (
      !(await useUi.getState().confirm({
        title: t('git.repair.apply'),
        message: [
          t(reset ? 'git.repair.resetConfirm' : 'git.repair.safeConfirm', {
            branch: target,
          }),
          ...names,
        ].join('\n'),
        danger: reset || names.length > 0,
      }))
    )
      return
    setRunning(true)
    await branchMutation(
      root,
      'repair',
      async () => {
        await api.gitRepairApply(root, {
          expectedHead: data.head,
          target,
          expectedTargetHead: targetHead,
          locks: data.locks.filter((lock) => selected.has(lock.fingerprint)),
          syncRemotes: sync,
          resetChanges: reset,
          confirmed: true,
          resetPreview: reset ? data.resetPreview : null,
        })
      },
      true,
    )
    if (alive.current) {
      setRunning(false)
      await scan()
    }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      onMouseDown={(event) =>
        dismissOnBackdrop(event, onClose, !running && !useUi.getState().confirmReq)
      }
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.repair.title')}
        className="flex max-h-[85vh] w-[760px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={t('git.repair.title')}>
            {t('git.repair.title')}
          </h2>
          <button
            autoFocus
            disabled={running}
            onClick={onClose}
            className="shrink-0 rounded p-1 hover:bg-hover"
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="min-h-0 overflow-auto p-4 text-xs space-y-3">
          {reading ? <p className="text-muted">{t('diff.loading')}</p> : null}
          {data ? (
            <>
              <p className="flex items-center justify-between gap-3">
                <span className="text-muted">{t('git.repair.returnBranch')}</span>
                <strong
                  className="text-warning"
                  title={reset ? data.resetPreview?.branch : data.target}
                >
                  {reset ? data.resetPreview?.branch : data.target}
                </strong>
              </p>
              {data.operation ? (
                <p className="text-warning">
                  {t('git.repair.operation', { operation: data.operation })}
                </p>
              ) : null}
              {data.issues.map((issue, index) => (
                <p key={index} className="break-words text-danger">
                  {sanitizeGitText(errorText(issue))}
                </p>
              ))}
              {data.locks.length ? (
                data.locks.map((lock) => (
                  <label
                    key={lock.fingerprint}
                    className="flex items-center gap-3 border-b border-line-soft py-2"
                  >
                    <Checkbox
                      label={lock.path}
                      disabled={running || !lock.eligible}
                      checked={selected.has(lock.fingerprint)}
                      onChange={(checked) =>
                        setSelected((current) => {
                          const next = new Set(current)
                          if (checked) next.add(lock.fingerprint)
                          else next.delete(lock.fingerprint)
                          return next
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 break-all">{lock.path}</span>
                    {!lock.eligible ? (
                      <span className="shrink-0 text-warning">{t('git.repair.active')}</span>
                    ) : null}
                  </label>
                ))
              ) : (
                <p className="text-muted">{t('git.repair.clean')}</p>
              )}
              {data.remotes.map((remote) => (
                <div key={remote.name} className="rounded border border-line-soft p-3">
                  <strong>{remote.name}</strong>
                  <p className="mt-1 text-muted">
                    {t('git.repair.remoteSummary', {
                      branches: remote.branchDifferences,
                      missing: remote.missingTags.length,
                      local: remote.localOnlyTags.length,
                      conflicts: remote.conflictingTags.length,
                    })}
                  </p>
                  {remote.conflictingTags.length ? (
                    <p className="mt-1 break-words text-warning">
                      {remote.conflictingTags.join(', ')}
                    </p>
                  ) : null}
                </div>
              ))}
            </>
          ) : null}
          <label className="flex items-center gap-2">
            <Checkbox
              label={t('git.repair.sync')}
              checked={sync}
              disabled={running}
              onChange={setSync}
            />
            {t('git.repair.sync')}
          </label>
          <label className="flex items-center gap-2 text-danger">
            <Checkbox
              label={t('git.graph.resetPrimary')}
              checked={reset}
              disabled={running}
              onChange={setReset}
            />
            {t('git.graph.resetPrimary')}
          </label>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <button
            disabled={running || reading}
            className={settingsButton}
            onClick={() => void scan()}
          >
            <span className="min-w-0 truncate" title={t('git.repair.scan')}>
              {t('git.repair.scan')}
            </span>
          </button>
          <button
            disabled={
              running ||
              reading ||
              !data ||
              data.locks.some((lock) => !lock.eligible) ||
              (reset && !data.resetPreview)
            }
            className={`${settingsButton} git-button-primary`}
            onClick={() => void apply()}
          >
            <span className="min-w-0 truncate" title={t('git.repair.apply')}>
              {t('git.repair.apply')}
            </span>
          </button>
          <button disabled={running} className={settingsButton} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
