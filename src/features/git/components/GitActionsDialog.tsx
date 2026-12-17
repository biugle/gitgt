import { useEffect, useState } from 'react'
import { api, type GitActionTitleColor, type GitActions } from '../lib/ipc'
import { useT } from '../i18n'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { gitActionTitleClass, runGitAction } from '../lib/gitActions'
import { reportGitError } from '../lib/gitErrors'
import defaults from '../lib/gitActionDefaults.json'
import { Icon } from './Icon'
import { Picker } from './Picker'
import { settingsInput, settingsButton, settingsPicker, Toggle } from './SettingsControls'
import { blockEscapeDismissal } from './dialogBackdrop'
import { GitActionEnvironmentDialog } from './GitActionEnvironmentDialog'

export function GitActionsDialog({
  root,
  config,
  initial,
  onSaved,
  onOutputStarted,
  onClose,
}: {
  root: string
  config: GitActions
  initial?: string
  onSaved: (config: GitActions) => void
  onOutputStarted: (executionId: string) => void
  onClose: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy))
  const [actions, setActions] = useState(config.actions),
    [selected, setSelected] = useState(initial ?? config.actions[0]?.id ?? ''),
    [revision, setRevision] = useState(config.revision),
    [showOutput, setShowOutput] = useState(config.showOutput),
    [running, setRunning] = useState(false),
    [saving, setSaving] = useState(false),
    [environmentDialog, setEnvironmentDialog] = useState(false)
  const actionsChanged = JSON.stringify(actions) !== JSON.stringify(config.actions)
  const changed = actionsChanged || showOutput !== config.showOutput
  const action = actions.find((action) => action.id === selected),
    locked = running || saving || busy
  const selectedIndex = actions.findIndex((item) => item.id === selected)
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
    let taskStarted = false
    try {
      if (changed) {
        const saved = await api.gitSaveActions(actions, showOutput, revision)
        setRevision(saved.revision)
        onSaved(saved)
      }
      await runGitAction(
        root,
        action,
        (id) => {
          taskStarted = true
          if (showOutput) {
            onOutputStarted(id)
          }
        },
        showOutput,
      )
    } catch (error) {
      if (!showOutput || !taskStarted) reportGitError(error, root, action.name)
    } finally {
      setRunning(false)
    }
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const { confirmReq, promptReq } = useUi.getState()
      if (!confirmReq && !promptReq) blockEscapeDismissal(event)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
  const save = async () => {
    if (!valid || locked) return
    setSaving(true)
    try {
      const saved = await api.gitSaveActions(actions, showOutput, revision)
      setRevision(saved.revision)
      onSaved(saved)
    } catch (error) {
      reportGitError(error, root, t('git.actions.title'))
    } finally {
      setSaving(false)
    }
  }
  const saveShowOutput = async (value: boolean) => {
    if (value === showOutput || locked) return
    setSaving(true)
    try {
      const saved = await api.gitSaveActions(config.actions, value, revision)
      setRevision(saved.revision)
      setShowOutput(saved.showOutput)
      onSaved(saved)
    } catch (error) {
      reportGitError(error, root, t('git.actions.title'))
    } finally {
      setSaving(false)
    }
  }
  const moveSelected = (direction: -1 | 1) => {
    setActions((current) => {
      const from = current.findIndex((item) => item.id === selected)
      const to = from + direction
      if (from < 0 || to < 0 || to >= current.length) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-5"
      data-shortcut-dialog
    >
      <div
        role="dialog"
        data-git-dialog
        aria-modal="true"
        aria-label={t('git.actions.title')}
        className="flex h-[560px] max-h-[88vh] w-[900px] max-w-full flex-col overflow-hidden rounded-popup border border-line bg-panel shadow-popup"
      >
        <div className="flex shrink-0 items-center border-b border-line px-4 py-3">
          <h2
            className="min-w-0 truncate font-semibold"
            data-tip={t('git.actions.title')}
            title={t('git.actions.title')}
          >
            {t('git.actions.title')}
          </h2>
          <div className="ml-4 flex shrink-0 items-center gap-1 text-2xs text-muted">
            <Toggle
              value={showOutput}
              onChange={(value) => void saveShowOutput(value)}
              disabled={locked}
              ariaLabel={t('git.actions.showOutput')}
              role="switch"
            />
            <span>{t('git.actions.showOutput')}</span>
          </div>
          <button
            type="button"
            className="ml-auto shrink-0 cursor-pointer rounded p-1 hover:bg-hover disabled:cursor-not-allowed"
            disabled={locked}
            onClick={onClose}
            aria-label={t('common.close')}
            data-tip={t('common.close')}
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
                  type="button"
                  className={`flex h-8 w-full cursor-pointer items-center px-3 text-left text-xs disabled:cursor-not-allowed ${selected === item.id ? 'bg-row-selected' : 'hover:bg-hover'}`}
                  disabled={locked}
                  onClick={() => setSelected(item.id)}
                  data-tip={item.name}
                  title={item.name}
                >
                  <span className={`truncate ${gitActionTitleClass(item.titleColor)}`}>
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex gap-1 border-t border-line p-2">
              <button
                type="button"
                className={`${settingsButton} cursor-pointer`}
                disabled={locked || selectedIndex <= 0}
                aria-label={t('git.actions.moveUp')}
                data-tip={t('git.actions.moveUp')}
                title={t('git.actions.moveUp')}
                onClick={() => moveSelected(-1)}
              >
                <Icon name="arrow-up" size={13} />
              </button>
              <button
                type="button"
                className={`${settingsButton} cursor-pointer`}
                disabled={locked || selectedIndex < 0 || selectedIndex >= actions.length - 1}
                aria-label={t('git.actions.moveDown')}
                data-tip={t('git.actions.moveDown')}
                title={t('git.actions.moveDown')}
                onClick={() => moveSelected(1)}
              >
                <Icon name="arrow-down" size={13} />
              </button>
              <button
                type="button"
                className={`${settingsButton} cursor-pointer`}
                disabled={locked || actions.length >= defaults.limits.actions}
                aria-label={t('git.actions.add')}
                data-tip={t('git.actions.add')}
                title={t('git.actions.add')}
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
                type="button"
                className={`${settingsButton} cursor-pointer`}
                disabled={locked || !action}
                aria-label={t('git.actions.remove')}
                data-tip={t('git.actions.remove')}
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
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(event) =>
                      setActions((current) =>
                        current.map((item) =>
                          item.id === selected ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                  />
                </label>
                <label className="text-xs text-muted">
                  {t('git.actions.titleColor')}
                  <Picker
                    label={t('git.actions.titleColor')}
                    buttonLabel={t('git.actions.titleColor')}
                    hideLabel
                    value={action.titleColor ?? 'default'}
                    options={[
                      { id: 'default', label: t('git.actions.titleColorDefault') },
                      { id: 'accent', label: t('git.actions.titleColorAccent') },
                      { id: 'success', label: t('git.actions.titleColorSuccess') },
                      { id: 'warning', label: t('git.actions.titleColorWarning') },
                      { id: 'danger', label: t('git.actions.titleColorDanger') },
                    ]}
                    onPick={(value) =>
                      setActions((current) =>
                        current.map((item) =>
                          item.id === selected
                            ? { ...item, titleColor: value as GitActionTitleColor }
                            : item,
                        ),
                      )
                    }
                    disabled={locked}
                    className={`${settingsPicker} mt-1 w-full cursor-pointer`}
                    valueClassName={gitActionTitleClass(action.titleColor) || 'text-fg'}
                    minMenuWidth={280}
                    maxMenuWidth={420}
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
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
          <button
            type="button"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--r-control)] border border-danger/55 bg-danger/5 text-danger shadow-sm hover:bg-danger/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-danger disabled:cursor-not-allowed disabled:opacity-40"
            disabled={locked}
            aria-label={t('git.actions.environmentVariables')}
            data-tip={t('git.actions.environmentVariables')}
            title={t('git.actions.environmentVariables')}
            onClick={() => setEnvironmentDialog(true)}
          >
            <Icon name="settings" size={16} />
          </button>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className={`${settingsButton} cursor-pointer`}
              disabled={locked || !valid || !action}
              onClick={() => void run()}
            >
              <span
                className="min-w-0 truncate"
                data-tip={
                  actionsChanged ? `${t('common.save')} → ${t('tasks.run')}` : t('tasks.run')
                }
                title={actionsChanged ? `${t('common.save')} → ${t('tasks.run')}` : t('tasks.run')}
              >
                {actionsChanged ? `${t('common.save')} → ${t('tasks.run')}` : t('tasks.run')}
              </span>
            </button>
            <button
              type="button"
              className={`${settingsButton} cursor-pointer`}
              disabled={locked}
              onClick={onClose}
            >
              <span
                className="min-w-0 truncate"
                data-tip={t('common.close')}
                title={t('common.close')}
              >
                {t('common.close')}
              </span>
            </button>
            <button
              type="button"
              className={`${settingsButton} git-button-primary cursor-pointer`}
              disabled={locked || !valid}
              onClick={() => void save()}
            >
              <span
                className="min-w-0 truncate"
                data-tip={t('common.save')}
                title={t('common.save')}
              >
                {t('common.save')}
              </span>
            </button>
          </div>
        </div>
      </div>
      {environmentDialog ? (
        <GitActionEnvironmentDialog root={root} onClose={() => setEnvironmentDialog(false)} />
      ) : null}
    </div>
  )
}
