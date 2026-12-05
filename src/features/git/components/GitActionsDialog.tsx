import { useEffect, useRef, useState } from 'react'
import { api, type GitActions } from '../lib/ipc'
import { useT } from '../i18n'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { runGitAction } from '../lib/gitActions'
import { reportGitError } from '../lib/gitErrors'
import defaults from '../lib/gitActionDefaults.json'
import { Icon } from './Icon'
import { settingsInput, settingsButton } from './SettingsControls'
import { dismissOnBackdrop } from './dialogBackdrop'

export function GitActionsDialog({
  root,
  config,
  initial,
  autoRun = false,
  onSaved,
  onClose,
}: {
  root: string
  config: GitActions
  initial?: string
  autoRun?: boolean
  onSaved: (config: GitActions) => void
  onClose: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [actions, setActions] = useState(config.actions),
    [selected, setSelected] = useState(initial ?? config.actions[0]?.id ?? ''),
    [revision, setRevision] = useState(config.revision),
    [running, setRunning] = useState(false),
    [saving, setSaving] = useState(false)
  const started = useRef(false)
  const changed = JSON.stringify(actions) !== JSON.stringify(config.actions)
  const action = actions.find((action) => action.id === selected),
    locked = running || saving || busy
  const valid = actions.every(
    (action) =>
      action.name.trim() &&
      action.command.trim() &&
      new TextEncoder().encode(action.name).length <= defaults.limits.nameBytes &&
      new TextEncoder().encode(action.command).length <= defaults.limits.commandBytes,
  )
  const run = async () => {
    if (!action || locked || !valid) return
    if (
      !(await useUi.getState().confirm({
        title: `${changed ? t('common.save') + ' → ' : ''}${action.name}`,
        message: t('git.actions.runConfirm', { command: action.command }),
        danger: true,
      }))
    )
      return
    setRunning(true)
    let closed = false
    try {
      if (changed) {
        const saved = await api.gitSaveActions(actions, revision)
        setRevision(saved.revision)
        onSaved(saved)
      }
      onClose()
      closed = true
      await runGitAction(root, action, () => {})
    } catch (error) {
      reportGitError(error, root, action.name)
    } finally {
      if (!closed) setRunning(false)
    }
  }
  useEffect(() => {
    if (autoRun && !started.current) {
      started.current = true
      void run()
    }
  }, [])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !locked && !useUi.getState().confirmReq) {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [locked, onClose])
  const save = async () => {
    if (!valid || locked) return
    setSaving(true)
    try {
      const saved = await api.gitSaveActions(actions, revision)
      setRevision(saved.revision)
      onSaved(saved)
    } catch (error) {
      reportGitError(error, root, t('git.actions.title'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
      onMouseDown={(event) =>
        dismissOnBackdrop(event, onClose, !locked && !useUi.getState().confirmReq)
      }
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.actions.title')}
        className="flex h-[560px] max-h-[88vh] w-[900px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2 className="flex-1 font-semibold min-w-0 truncate" title={t('git.actions.title')}>
            {t('git.actions.title')}
          </h2>
          <button
            className="shrink-0 rounded p-1 hover:bg-hover"
            disabled={locked}
            onClick={onClose}
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="git-actions-sidebar flex w-[230px] min-w-0 shrink-0 flex-col border-r border-line-soft">
            <div className="min-h-0 flex-1 overflow-auto py-1">
              {actions.map((item) => (
                <button
                  key={item.id}
                  className={`flex h-8 w-full items-center px-3 text-left text-xs ${selected === item.id ? 'bg-row-selected' : 'hover:bg-hover'}`}
                  disabled={locked}
                  onClick={() => setSelected(item.id)}
                  title={item.name}
                >
                  <span className="truncate">{item.name}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-1 border-t border-line p-2">
              <button
                className={settingsButton}
                disabled={locked || actions.length >= defaults.limits.actions}
                aria-label={t('git.actions.add')}
                onClick={() => {
                  const id = crypto.randomUUID()
                  setActions((current) => [
                    ...current,
                    { id, name: t('git.actions.new'), command: '' },
                  ])
                  setSelected(id)
                }}
              >
                <Icon name="plus" size={13} />
              </button>
              <button
                className={settingsButton}
                disabled={locked || !action}
                aria-label={t('git.actions.remove')}
                title={t('git.actions.remove')}
                onClick={() => {
                  setActions((current) => current.filter((item) => item.id !== selected))
                  setSelected(actions.find((item) => item.id !== selected)?.id ?? '')
                }}
              >
                <Icon name="minus" size={13} />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
            {action ? (
              <>
                <label className="text-xs text-muted">
                  {t('git.actions.name')}
                  <input
                    className={`${settingsInput} mt-1`}
                    value={action.name}
                    disabled={locked}
                    maxLength={defaults.limits.nameBytes}
                    onChange={(event) =>
                      setActions((current) =>
                        current.map((item) =>
                          item.id === selected ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                  />
                </label>
                <label className="flex min-h-0 flex-col text-xs text-muted">
                  {t('git.actions.command')}
                  <textarea
                    className={`${settingsInput} mt-1 h-[160px] resize-none font-mono`}
                    value={action.command}
                    disabled={locked}
                    maxLength={defaults.limits.commandBytes}
                    onChange={(event) =>
                      setActions((current) =>
                        current.map((item) =>
                          item.id === selected ? { ...item, command: event.target.value } : item,
                        ),
                      )
                    }
                  />
                </label>
              </>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <button
            className={settingsButton}
            disabled={locked || !valid || !action}
            onClick={() => void run()}
          >
            <span
              className="min-w-0 truncate"
              title={changed ? `${t('common.save')} → ${t('tasks.run')}` : t('tasks.run')}
            >
              {changed ? `${t('common.save')} → ${t('tasks.run')}` : t('tasks.run')}
            </span>
          </button>
          <button className={settingsButton} disabled={locked} onClick={onClose}>
            <span className="min-w-0 truncate" title={t('common.close')}>
              {t('common.close')}
            </span>
          </button>
          <button
            className={`${settingsButton} git-button-primary`}
            disabled={locked || !valid}
            onClick={() => void save()}
          >
            <span className="min-w-0 truncate" title={t('common.save')}>
              {t('common.save')}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
