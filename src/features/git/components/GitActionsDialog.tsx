import { useEffect, useMemo, useState } from 'react'
import {
  api,
  type GitAction,
  type GitActionProjectOption,
  type GitActionTitleColor,
  type GitActionTriggerCondition,
  type GitActionTriggerConfig,
  type GitActions,
} from '../lib/ipc'
import { useT } from '../i18n'
import { useGit } from '../store/git'
import { useUi } from '../store/ui'
import { gitActionTitleClass, runGitAction } from '../lib/gitActions'
import {
  defaultGitActionTriggerCondition,
  gitActionConfigByteLength,
  findGitActionTriggerConflicts,
  formatGitActionTriggerBranches,
  gitActionProjectKey,
  gitActionTriggerIssue,
  gitActionTriggerSelectionCounts,
  isValidGitActionTrigger,
  parseGitActionTriggerBranches,
} from '../lib/gitActionTriggers'
import { reportGitError } from '../lib/gitErrors'
import defaults from '../lib/gitActionDefaults.json'
import { Icon } from './Icon'
import { Picker } from './Picker'
import { settingsInput, settingsButton, settingsPicker, Toggle } from './SettingsControls'
import { MultiPicker, type MultiPickerOption } from './MultiPicker'
import { blockEscapeDismissal } from './dialogBackdrop'
import { GitActionEnvironmentDialog } from './GitActionEnvironmentDialog'

export function GitActionsDialog({
  root,
  projectRoot,
  projects,
  config,
  initial,
  onSaved,
  onOutputStarted,
  onClose,
}: {
  root: string
  projectRoot?: string
  projects?: GitActionProjectOption[]
  config: GitActions
  initial?: string
  onSaved: (config: GitActions) => void
  onOutputStarted: (executionId: string) => void
  onClose: () => void
}) {
  const t = useT(),
    busy = useGit((state) => Boolean(state.busy)),
    actionExecution = useGit((state) => state.actionExecution)
  const initialSelectedActionId = initial ?? config.actions[0]?.id ?? ''
  const initiallyExpanded =
    config.actions.find((item) => item.id === initialSelectedActionId)?.trigger?.enabled === true
  const [actions, setActions] = useState(config.actions),
    [selected, setSelected] = useState(initialSelectedActionId),
    [revision, setRevision] = useState(config.revision),
    [showOutput, setShowOutput] = useState(config.showOutput),
    [running, setRunning] = useState(false),
    [saving, setSaving] = useState(false),
    [environmentDialog, setEnvironmentDialog] = useState(false),
    [advancedOpen, setAdvancedOpen] = useState(initiallyExpanded)
  const triggerConflicts = findGitActionTriggerConflicts(actions)
  const actionsChanged = JSON.stringify(actions) !== JSON.stringify(config.actions)
  const changed = actionsChanged || showOutput !== config.showOutput
  const actionConfigBytes = gitActionConfigByteLength(actions, showOutput)
  const actionConfigTooLarge = actionConfigBytes > defaults.limits.configBytes
  const action = actions.find((action) => action.id === selected),
    locked = running || saving || busy || Boolean(actionExecution),
    runLoading = running || Boolean(actionExecution)
  const selectedIndex = actions.findIndex((item) => item.id === selected)
  const valid =
    actions.every(
      (action) =>
        action.name.trim() &&
        action.command.trim() &&
        new TextEncoder().encode(action.name).length <= defaults.limits.nameBytes &&
        new TextEncoder().encode(action.command).length <= defaults.limits.commandBytes &&
        (!action.trigger || isValidGitActionTrigger(action.trigger)),
    ) &&
    triggerConflicts.size === 0 &&
    !actionConfigTooLarge
  const run = async () => {
    if (!action || locked || !valid) return
    const effectiveShowOutput = action.showOutput ?? showOutput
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
          if (effectiveShowOutput) {
            onOutputStarted(id)
          }
        },
        effectiveShowOutput,
      )
    } catch (error) {
      if (!effectiveShowOutput || !taskStarted) reportGitError(error, root, action.name)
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
                  onClick={() => {
                    setSelected(item.id)
                    setAdvancedOpen(item.trigger?.enabled === true)
                  }}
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
                  setAdvancedOpen(false)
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
                  const nextAction = actions.find((item) => item.id !== selected)
                  setActions((current) => current.filter((item) => item.id !== selected))
                  setSelected(nextAction?.id ?? '')
                  setAdvancedOpen(nextAction?.trigger?.enabled === true)
                }}
              >
                <Icon name="minus" size={13} />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
            {action ? (
              <>
                <label className="shrink-0 text-xs text-muted">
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
                <label className="shrink-0 text-xs text-muted">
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
                <label className="flex shrink-0 flex-col text-xs text-muted">
                  {t('git.actions.command')}
                  <textarea
                    className={`${settingsInput} mt-1 h-[160px] shrink-0 resize-none font-mono`}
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
                <div className="min-w-0 shrink-0">
                  <button
                    type="button"
                    className="flex h-7 w-full cursor-pointer items-center gap-1 rounded px-1 text-left text-xs text-muted hover:bg-hover hover:text-fg"
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((value) => !value)}
                  >
                    <Icon name={advancedOpen ? 'chevron-down' : 'chevron-right'} size={12} />
                    <span>{t('git.actions.advanced')}</span>
                  </button>
                  {advancedOpen ? (
                    <GitActionAdvancedSettings
                      action={action}
                      globalShowOutput={showOutput}
                      projectRoot={projectRoot ?? root}
                      projects={projects}
                      disabled={locked}
                      triggerConflict={triggerConflicts.has(action.id)}
                      onActionChange={(next) =>
                        setActions((current) =>
                          current.map((item) => (item.id === selected ? next : item)),
                        )
                      }
                    />
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </div>
        {actionConfigTooLarge ? (
          <p
            className="shrink-0 border-t border-line-soft px-4 py-1.5 text-2xs text-danger"
            role="alert"
          >
            {t('git.actions.configTooLarge', {
              count: actionConfigBytes,
              max: defaults.limits.configBytes,
            })}
          </p>
        ) : null}
        {!valid && !actionConfigTooLarge ? (
          <p
            className="shrink-0 border-t border-line-soft px-4 py-1.5 text-2xs text-danger"
            role="alert"
          >
            {t('git.actions.saveBlocked')}
          </p>
        ) : null}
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
              aria-busy={runLoading}
              onClick={() => void run()}
            >
              {runLoading ? (
                <Icon name="spinner" size={12} className="shrink-0 animate-spin" />
              ) : null}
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

function GitActionAdvancedSettings({
  action,
  globalShowOutput,
  projectRoot,
  projects,
  disabled,
  triggerConflict,
  onActionChange,
}: {
  action: GitAction
  globalShowOutput: boolean
  projectRoot: string
  projects?: GitActionProjectOption[]
  disabled: boolean
  triggerConflict: boolean
  onActionChange: (action: GitAction) => void
}) {
  const t = useT()
  const emptyTrigger: GitActionTriggerConfig = {
    enabled: false,
    conditions: [defaultGitActionTriggerCondition],
    projects: [],
    branches: [],
    promptTimeoutSeconds: 10,
    autoRun: false,
  }
  const trigger = action.trigger ?? emptyTrigger
  const triggerCounts = gitActionTriggerSelectionCounts(trigger)
  const triggerIssue = gitActionTriggerIssue(trigger)
  const showTriggerTargets =
    trigger.enabled || trigger.projects.length > 0 || trigger.branches.length > 0
  const [secondsDraft, setSecondsDraft] = useState(String(trigger.promptTimeoutSeconds))
  const [branchDraft, setBranchDraft] = useState(() => ({
    actionId: action.id,
    value: formatGitActionTriggerBranches(trigger.branches),
  }))
  const branchInputValue =
    branchDraft.actionId === action.id
      ? branchDraft.value
      : formatGitActionTriggerBranches(trigger.branches)
  const projectSources = useMemo(
    () =>
      projects?.length
        ? projects
        : [
            {
              root: projectRoot,
              name:
                projectRoot
                  .replace(/[\\/]+$/, '')
                  .split(/[\\/]/)
                  .at(-1) || projectRoot,
            },
          ],
    [projectRoot, projects],
  )
  const [projectOptions, setProjectOptions] = useState<MultiPickerOption[]>([])
  const projectOptionsWithUnknown = useMemo(() => {
    const options = [...projectOptions]
    for (const id of trigger.projects) {
      if (!options.some((option) => option.id === id))
        options.push({ id, label: `${t('git.actions.trigger.unknownProject')} ${id.slice(-8)}` })
    }
    return options
  }, [projectOptions, t, trigger.projects])
  useEffect(() => {
    let alive = true
    void Promise.all(
      projectSources.map(async (project) => ({
        id: await gitActionProjectKey(project.root),
        label: project.name,
      })),
    )
      .then((options) => {
        if (!alive) return
        const unique = new Map<string, MultiPickerOption>()
        for (const option of options) if (!unique.has(option.id)) unique.set(option.id, option)
        setProjectOptions([...unique.values()])
      })
      .catch(() => {
        if (alive) setProjectOptions([])
      })
    return () => {
      alive = false
    }
  }, [projectSources])

  useEffect(
    () => setSecondsDraft(String(trigger.promptTimeoutSeconds)),
    [action.id, trigger.promptTimeoutSeconds],
  )

  const updateTrigger = (patch: Partial<GitActionTriggerConfig>) =>
    onActionChange({ ...action, trigger: { ...trigger, ...patch } })
  const updateTimeout = (raw: string, commit = false) => {
    setSecondsDraft(raw)
    if (!raw || !/^\d+$/.test(raw)) {
      if (commit) setSecondsDraft(String(trigger.promptTimeoutSeconds))
      return
    }
    const limits = defaults.limits
    const parsed = Number(raw)
    if (parsed >= limits.triggerPromptSecondsMin && parsed <= limits.triggerPromptSecondsMax)
      updateTrigger({ promptTimeoutSeconds: parsed })
    else if (commit) {
      const bounded = Math.min(
        limits.triggerPromptSecondsMax,
        Math.max(limits.triggerPromptSecondsMin, parsed),
      )
      updateTrigger({ promptTimeoutSeconds: bounded })
      setSecondsDraft(String(bounded))
    }
  }
  const actionShowOutput = action.showOutput ?? globalShowOutput

  return (
    <section className="mt-1 space-y-2 rounded-control border border-line-soft bg-bg/30 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft pb-2">
        <div className="flex shrink-0 items-center gap-2">
          <Toggle
            value={trigger.enabled}
            onChange={(enabled) => updateTrigger({ enabled })}
            disabled={disabled}
            ariaLabel={t('git.actions.trigger.use')}
            role="switch"
          />
          <span className="text-xs text-fg">{t('git.actions.trigger.use')}</span>
          <span
            role="img"
            tabIndex={0}
            className="-ml-1 flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded text-muted hover:bg-hover hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={t('git.actions.trigger.helpTitle')}
            data-tip={t('git.actions.trigger.help')}
            title={t('git.actions.trigger.help')}
          >
            <Icon name="help-circle" size={14} />
          </span>
        </div>
        {trigger.enabled || showTriggerTargets ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 text-2xs text-muted">
                {t('git.actions.trigger.conditions')}
              </span>
              <MultiPicker
                label={t('git.actions.trigger.conditions')}
                value={trigger.conditions}
                options={(defaults.triggerConditions as GitActionTriggerCondition[]).map(
                  (condition) => ({ id: condition, label: condition }),
                )}
                onPick={(conditions) =>
                  updateTrigger({ conditions: conditions as GitActionTriggerCondition[] })
                }
                disabled={disabled}
                maxSelected={triggerCounts.maxConditions}
                emptyLabel={t('git.actions.trigger.selectConditions')}
                emptyMenuLabel={t('git.actions.trigger.noConditions')}
                className="min-w-[150px]"
              />
            </div>
          </>
        ) : null}
      </div>

      {showTriggerTargets ? (
        <>
          <div className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-2">
            <span className="text-2xs text-muted">{t('git.actions.trigger.projects')}</span>
            <MultiPicker
              label={t('git.actions.trigger.projects')}
              value={trigger.projects}
              options={projectOptionsWithUnknown}
              onPick={(projects) => updateTrigger({ projects })}
              disabled={disabled}
              maxSelected={triggerCounts.maxProjects}
              emptyLabel={t('git.actions.trigger.selectProjects')}
              emptyMenuLabel={t('git.actions.trigger.noProjects')}
              searchable
            />
          </div>
          <label className="grid grid-cols-[76px_minmax(0,1fr)] items-start gap-2">
            <span className="pt-1 text-2xs text-muted">{t('git.actions.trigger.branches')}</span>
            <div className="flex min-w-0 items-center gap-2">
              <input
                type="text"
                className={`${settingsInput} min-w-0 flex-1 font-mono`}
                aria-label={t('git.actions.trigger.branches')}
                placeholder={t('git.actions.trigger.branchPlaceholder')}
                value={branchInputValue}
                maxLength={defaults.limits.configBytes}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={disabled}
                onChange={(event) => {
                  const value = event.target.value
                  setBranchDraft({ actionId: action.id, value })
                  updateTrigger({ branches: parseGitActionTriggerBranches(value) })
                }}
                onBlur={(event) => {
                  const branches = parseGitActionTriggerBranches(event.target.value)
                  setBranchDraft({
                    actionId: action.id,
                    value: formatGitActionTriggerBranches(branches),
                  })
                  updateTrigger({ branches })
                }}
              />
              <span
                className={`min-w-[3.5rem] shrink-0 text-right text-2xs tabular-nums ${triggerCounts.branches > triggerCounts.maxBranches ? 'text-danger' : 'text-muted'}`}
                title={t('git.actions.trigger.branchCount', {
                  count: triggerCounts.branches,
                  max: triggerCounts.maxBranches,
                })}
              >
                {triggerCounts.branches}/{triggerCounts.maxBranches}
              </span>
            </div>
          </label>
        </>
      ) : null}

      <div className="flex min-h-7 min-w-0 flex-nowrap items-center gap-2 border-t border-line-soft pt-2">
        <Toggle
          value={actionShowOutput}
          onChange={(showOutput) =>
            onActionChange({
              ...action,
              showOutput: showOutput === globalShowOutput ? undefined : showOutput,
            })
          }
          disabled={disabled}
          ariaLabel={t('git.actions.showOutput')}
          role="switch"
        />
        <span className="text-xs text-fg">{t('git.actions.showOutput')}</span>
        <span
          className={`ml-auto shrink-0 text-right text-2xs ${actionShowOutput ? 'text-success' : 'text-muted'}`}
          data-git-action-output-status
        >
          {t(
            actionShowOutput
              ? 'git.actions.trigger.outputShown'
              : 'git.actions.trigger.outputHidden',
          )}
        </span>
      </div>

      <div className="flex min-h-7 min-w-0 flex-nowrap items-center gap-x-3 border-t border-line-soft pt-2">
        <Toggle
          value={trigger.autoRun}
          onChange={(autoRun) => updateTrigger({ autoRun })}
          disabled={disabled || !trigger.enabled}
          ariaLabel={t('git.actions.trigger.auto')}
          role="switch"
        />
        <span className="shrink-0 whitespace-nowrap text-xs text-fg">
          {t('git.actions.trigger.auto')}
        </span>
        {trigger.enabled && !trigger.autoRun ? (
          <label className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-2xs text-muted">
            {t('git.actions.trigger.promptSeconds')}
            <input
              type="number"
              className={`${settingsInput} w-[96px] shrink-0 px-1 text-center`}
              aria-label={t('git.actions.trigger.promptSeconds')}
              min={defaults.limits.triggerPromptSecondsMin}
              max={defaults.limits.triggerPromptSecondsMax}
              step={1}
              value={secondsDraft}
              disabled={disabled}
              onChange={(event) => updateTimeout(event.target.value)}
              onBlur={(event) => updateTimeout(event.target.value, true)}
            />
            <span>{t('git.actions.trigger.seconds')}</span>
          </label>
        ) : null}
        <span
          className="ml-auto min-w-0 truncate text-right text-2xs text-muted"
          data-tip={
            trigger.enabled
              ? t(
                  trigger.autoRun
                    ? 'git.actions.trigger.autoHint'
                    : 'git.actions.trigger.manualHint',
                )
              : t('git.actions.trigger.requiresTrigger')
          }
          title={
            trigger.enabled
              ? t(
                  trigger.autoRun
                    ? 'git.actions.trigger.autoHint'
                    : 'git.actions.trigger.manualHint',
                )
              : t('git.actions.trigger.requiresTrigger')
          }
        >
          {trigger.enabled
            ? t(trigger.autoRun ? 'git.actions.trigger.autoHint' : 'git.actions.trigger.manualHint')
            : t('git.actions.trigger.requiresTrigger')}
        </span>
      </div>

      {triggerIssue ? (
        <p className="text-2xs text-danger" role="alert">
          {triggerIssue === 'branchesLimit'
            ? t('git.actions.trigger.tooManyBranches', {
                count: triggerCounts.branches,
                max: triggerCounts.maxBranches,
              })
            : triggerIssue === 'combinationsLimit'
              ? t('git.actions.trigger.tooManyCombinations', {
                  count: triggerCounts.combinations,
                  max: triggerCounts.maxCombinations,
                })
              : triggerIssue === 'branchBytesLimit' || triggerIssue === 'invalidBranches'
                ? t('git.actions.trigger.invalidBranches', {
                    max: defaults.limits.triggerBranchBytes,
                  })
                : t('git.actions.trigger.incomplete')}
        </p>
      ) : null}
      {trigger.enabled && triggerConflict ? (
        <p className="text-2xs text-danger" role="alert">
          {t('git.actions.trigger.conflict')}
        </p>
      ) : null}
    </section>
  )
}
