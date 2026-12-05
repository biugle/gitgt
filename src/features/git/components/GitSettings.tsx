import { GitSettingsSaveContext, type SettingsSaveAction } from './GitSettingsSave'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type GitIdentity, type GitPreferences, type GitRemote } from '../lib/ipc'
import { useGit, waitForIndexQueue } from '../store/git'
import { useUi } from '../store/ui'
import { useTabs } from '../store/tabs'
import { useWorkspace } from '../store/workspace'
import { useT, type MessageKey } from '../i18n'
import {
  Card,
  Row,
  Toggle,
  SettingsChoices,
  settingsButton,
  settingsInput as inputStyle,
} from './SettingsControls'
import { openRemoteRepository } from '../lib/actions'
import { Icon } from './Icon'
import { GitEnvironmentSettings } from './GitEnvironmentSettings'
import { GitPreviewSettings } from './GitPreviewSettings'
import { GitSigningSettings } from './GitSigningSettings'
import { GitApplicationSettings } from './GitApplicationSettings'
import { GitGlobalSettings } from './GitGlobalSettings'
import { reportGitError } from '../lib/gitErrors'
import { dismissOnBackdrop } from './dialogBackdrop'

const fields: [keyof GitPreferences, MessageKey][] = [
  ['backgroundFetch', 'git.settings.backgroundFetch'],
  ['disableSubmoduleRecursion', 'git.settings.disableSubmoduleRecursion'],
]

function GitSettingLabel({ messageKey }: { messageKey: MessageKey }) {
  const t = useT()
  return <span title={t(messageKey)}>{t(messageKey)}</span>
}

export function GitSettings({ root, onClose }: { root: string | null; onClose: () => void }) {
  const t = useT()
  const [savingSection, setSavingSection] = useState(false)
  const savingSectionRef = useRef(false)
  const saveActions = useRef(new Map<string, SettingsSaveAction>())
  const registerSave = useCallback((id: string, action: SettingsSaveAction) => {
    saveActions.current.set(id, action)
    return () => {
      saveActions.current.delete(id)
    }
  }, [])
  const [preferenceDraft, setPreferenceDraft] = useState<GitPreferences | null>(null)
  const globalPreferences = useGit((s) => s.preferences)
  const projectPreferences = useGit((s) => (root ? s.projectPreferences[root] : undefined))
  const preferences = preferenceDraft ?? projectPreferences ?? globalPreferences
  const gitBusy = useGit((s) => s.busy) !== null
  const info = useGit((s) => (root ? s.identities[root] : undefined))
  const [section, setSection] = useState<
    'general' | 'global' | 'preview' | 'identity' | 'remotes' | 'authentication' | 'ssh' | 'signing'
  >('general')
  const [globalIdentity, setGlobalIdentity] = useState<GitIdentity | null>(null)
  const [scope, setScope] = useState<'global' | 'local'>(root ? 'local' : 'global')
  const [useGlobal, setUseGlobal] = useState(true)
  const [name, setName] = useState(''),
    [email, setEmail] = useState('')
  const [remotes, setRemotes] = useState<GitRemote[]>([])
  const [globalIgnore, setGlobalIgnore] = useState('')
  const [oldRemote, setOldRemote] = useState<string | null>(null)
  const [remoteName, setRemoteName] = useState(''),
    [url, setUrl] = useState('')
  const [running, setRunning] = useState(false),
    [loaded, setLoaded] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const identityDrafts = useRef(
    new Map<'global' | 'local', { name: string; email: string; useGlobal: boolean }>(),
  )
  const preferenceTouched = useRef(false),
    remoteTouched = useRef(false)
  const [visited, setVisited] = useState(new Set(['general']))
  const editIdentity = (patch: Partial<{ name: string; email: string; useGlobal: boolean }>) =>
    identityDrafts.current.set(scope, { name, email, useGlobal, ...patch })
  useEffect(() => {
    let disposed = false
    const git = useGit.getState()
    void Promise.all([
      api.gitGlobalIgnore().then((path) => {
        if (!disposed) setGlobalIgnore(path)
      }),
      git.loadPreferences(true),
      root ? git.loadProjectPreferences(root, true) : Promise.resolve(),
      root
        ? git.loadIdentity(root, true)
        : api.gitGlobalIdentity().then((identity) => {
            if (!disposed) setGlobalIdentity(identity)
          }),
      root
        ? api.gitRemotes(root).then((value) => {
            if (!disposed) setRemotes(value)
          })
        : Promise.resolve(),
    ])
      .catch((error) => reportGitError(error, root ?? '', t('git.settings.title')))
      .finally(() => {
        if (!disposed) setLoaded(true)
      })
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    return () => {
      disposed = true
    }
  }, [root])
  useEffect(() => {
    const draft = identityDrafts.current.get(scope)
    if (draft) {
      setName(draft.name)
      setEmail(draft.email)
      setUseGlobal(draft.useGlobal)
      return
    }
    const identity = scope === 'global' ? (info?.global ?? globalIdentity) : info?.effective
    setName(identity?.name ?? '')
    setEmail(identity?.email ?? '')
    setUseGlobal(info?.useGlobal ?? true)
  }, [info, scope, globalIdentity])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (useUi.getState().confirmReq || document.querySelector('[data-context-menu]')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (!savingSection && !running && !gitBusy && !useUi.getState().confirmReq) onClose()
      }
      if (event.key !== 'Tab') return
      const controls = [
        ...(ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)',
        ) ?? []),
      ]
      const visibleControls = controls.filter((control) => !control.closest('[hidden]'))
      if (!visibleControls.length) {
        event.preventDefault()
        return
      }
      if (event.shiftKey && document.activeElement === visibleControls[0]) {
        event.preventDefault()
        visibleControls.at(-1)?.focus()
      } else if (!event.shiftKey && document.activeElement === visibleControls.at(-1)) {
        event.preventDefault()
        visibleControls[0]?.focus()
      }
    }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  }, [onClose, running, gitBusy, savingSection])
  const run = async (operation: () => Promise<unknown>) => {
    const git = useGit.getState()
    if (running || git.busy) return false
    git.setBusy('settings')
    setRunning(true)
    try {
      if (root) await waitForIndexQueue(root)
      return (await operation()) !== false
    } catch (error) {
      reportGitError(error, root ?? '', t('git.settings.title'))
      return false
    } finally {
      git.setBusy(null)
      setRunning(false)
    }
  }
  useEffect(() => {
    if (!preferenceTouched.current && projectPreferences) setPreferenceDraft(projectPreferences)
  }, [projectPreferences])
  const editConfig = (target: 'global' | 'local' | 'ignore' | 'global-ignore') =>
    void run(async () => {
      const path = await api.gitPrepareConfig(root, target)
      await useTabs.getState().openExternalFile(path)
      onClose()
    })
  const saveRemote = () =>
    run(async () => {
      if (!root) return
      await api.gitSetRemote(root, oldRemote, remoteName.trim(), url.trim())
      setRemotes(await api.gitRemotes(root))
      setOldRemote(null)
      setRemoteName('')
      setUrl('')
      remoteTouched.current = false
      useGit.getState().invalidateBranches(root)
      await useGit.getState().loadBranches(root, true)
    })
  const saveSection = async () => {
    if (savingSectionRef.current || running || gitBusy || !loaded) return
    savingSectionRef.current = true
    setSavingSection(true)
    const failed = () => useUi.getState().toast(t('git.settings.saveFailed'), 'error')
    try {
      for (const action of [...saveActions.current.values()])
        if ((await action()) === false) {
          failed()
          return
        }
      if (root && preferenceDraft && preferenceTouched.current) {
        if (
          !(await run(() =>
            useGit
              .getState()
              .setProjectPreferences(
                root,
                Object.fromEntries(fields.map(([key]) => [key, preferenceDraft[key]])),
              ),
          ))
        ) {
          failed()
          return
        }
        preferenceTouched.current = false
      }
      const identities = [...identityDrafts.current]
      for (const [targetScope, draft] of identities) {
        if (
          !(await run(async () => {
            await api.gitSetIdentity(
              targetScope === 'local' ? root : null,
              targetScope === 'local' && draft.useGlobal,
              targetScope === 'local' && draft.useGlobal
                ? null
                : { name: draft.name.trim(), email: draft.email.trim() },
            )
          }))
        ) {
          failed()
          return
        }
        identityDrafts.current.delete(targetScope)
      }
      if (identities.length) {
        if (root) await useGit.getState().loadIdentity(root, true)
        else setGlobalIdentity(await api.gitGlobalIdentity())
      }
      if (remoteTouched.current && !(await saveRemote())) {
        failed()
        return
      }
      useUi.getState().toast(t('git.settings.saved'), 'success')
    } catch (error) {
      reportGitError(error, root ?? '', t('git.settings.title'))
      failed()
    } finally {
      savingSectionRef.current = false
      setSavingSection(false)
    }
  }
  return (
    <GitSettingsSaveContext.Provider value={registerSave}>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4"
        onMouseDown={(event) =>
          dismissOnBackdrop(
            event,
            onClose,
            !savingSection && !running && !gitBusy && !useUi.getState().confirmReq,
          )
        }
      >
        <div
          ref={ref}
          role="dialog"
          data-git-dialog
          aria-modal="true"
          data-shortcut-dialog
          aria-label={t('git.settings.title')}
          onMouseDown={(event) => event.stopPropagation()}
          className="flex h-[680px] max-h-[calc(100vh-32px)] w-[760px] max-w-full flex-col overflow-hidden rounded-dialog border border-line-soft bg-bg shadow-dialog"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-md font-semibold min-w-0 truncate" title={t('git.settings.title')}>
              {t('git.settings.title')}
            </h2>
            <button
              aria-label={t('common.close')}
              disabled={savingSection || running || gitBusy}
              className="flex h-6 w-6 items-center justify-center rounded hover:bg-hover"
              onClick={onClose}
              title={t('common.close')}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="flex shrink-0 justify-start overflow-x-auto border-b border-line px-4 py-2">
            <SettingsChoices
              value={section}
              className="git-settings-nav"
              onChange={(value) => {
                setSection(value)
                setVisited((current) => new Set([...current, value]))
              }}
              disabled={savingSection || running || gitBusy}
              label={t('git.settings.title')}
              options={[
                {
                  value: 'general',
                  label: t('git.config.navProject'),
                  tooltip: t('git.settings.general'),
                },
                {
                  value: 'global',
                  label: t('git.config.navGlobal'),
                  tooltip: t('git.settings.globalConfig'),
                },
                {
                  value: 'preview',
                  label: t('git.config.navPreview'),
                  tooltip: t('git.preview.title'),
                },
                {
                  value: 'identity',
                  label: t('git.config.navIdentity'),
                  tooltip: t('git.commitIdentity'),
                },
                {
                  value: 'signing',
                  label: t('git.config.navSigning'),
                  tooltip: t('git.signing.title'),
                },
                {
                  value: 'remotes',
                  label: t('git.config.navRemotes'),
                  tooltip: t('git.settings.remotes'),
                },
                {
                  value: 'authentication',
                  label: t('git.config.navAuthentication'),
                  tooltip: t('git.settings.authentication'),
                },
                { value: 'ssh', label: t('git.config.navSsh'), tooltip: t('git.settings.ssh') },
              ]}
            />
          </div>
          <fieldset
            disabled={savingSection}
            className="m-0 min-h-0 min-w-0 flex-1 overflow-y-auto border-0 p-4"
          >
            {visited.has('signing') ? (
              <div hidden={section !== 'signing'}>
                <GitSigningSettings root={root} />
              </div>
            ) : null}
            {visited.has('preview') ? (
              <div hidden={section !== 'preview'}>
                <GitPreviewSettings />
              </div>
            ) : null}
            {visited.has('global') ? (
              <div hidden={section !== 'global'}>
                <GitGlobalSettings root={root} />
              </div>
            ) : null}
            {(['authentication', 'ssh'] as const).map((value) =>
              visited.has(value) ? (
                <div key={value} hidden={section !== value}>
                  <GitEnvironmentSettings root={root} section={value} onClose={onClose} />
                </div>
              ) : null,
            )}
            <div hidden={section !== 'general'}>
              <GitApplicationSettings />
              <Card title={t('git.settings.projectPreferences')}>
                {fields.map(([key, label]) => (
                  <Row key={key} label={<GitSettingLabel messageKey={label} />}>
                    <Toggle
                      role="switch"
                      ariaLabel={t(label)}
                      value={
                        key === 'disableSubmoduleRecursion' ? !preferences[key] : preferences[key]
                      }
                      disabled={
                        savingSection ||
                        running ||
                        gitBusy ||
                        !loaded ||
                        !root ||
                        !projectPreferences
                      }
                      onChange={(value) => {
                        preferenceTouched.current = true
                        setPreferenceDraft({
                          ...preferences,
                          [key]: key === 'disableSubmoduleRecursion' ? !value : value,
                        })
                      }}
                    />
                  </Row>
                ))}
              </Card>
              <Card title={t('git.settings.globalConfig')}>
                <Row label={<GitSettingLabel messageKey="git.settings.editGlobal" />}>
                  <button
                    className={settingsButton}
                    disabled={savingSection || running || gitBusy}
                    onClick={() => editConfig('global')}
                  >
                    <span className="min-w-0 truncate" title={t('common.edit')}>
                      {t('common.edit')}
                    </span>
                  </button>
                </Row>
                <Row
                  label={
                    <div className="min-w-0">
                      <GitSettingLabel messageKey="git.settings.globalIgnore" />
                      {globalIgnore ? (
                        <p className="mt-1 truncate text-xs text-muted" title={globalIgnore}>
                          {globalIgnore}
                        </p>
                      ) : null}
                    </div>
                  }
                >
                  <div className="flex gap-2">
                    <button
                      className={settingsButton}
                      disabled={savingSection || running || gitBusy || !loaded}
                      onClick={() =>
                        void run(async () => {
                          const path = await api.gitChooseGlobalIgnore(
                            t('git.settings.globalIgnore'),
                          )
                          if (path !== null) {
                            setGlobalIgnore(path)
                            if (root) await useGit.getState().refresh(root, true)
                          }
                        })
                      }
                    >
                      <span className="min-w-0 truncate" title={t('git.settings.chooseFile')}>
                        {t('git.settings.chooseFile')}
                      </span>
                    </button>
                    {globalIgnore ? (
                      <button
                        className={settingsButton}
                        disabled={savingSection || running || gitBusy}
                        onClick={() => editConfig('global-ignore')}
                      >
                        <span className="min-w-0 truncate" title={t('common.edit')}>
                          {t('common.edit')}
                        </span>
                      </button>
                    ) : null}
                    {globalIgnore ? (
                      <button
                        className={`${settingsButton.replace('px-3', 'px-0')} w-7`}
                        disabled={savingSection || running || gitBusy}
                        title={t('git.settings.clearIgnore')}
                        aria-label={t('git.settings.clearIgnore')}
                        onClick={() =>
                          void run(async () => {
                            setGlobalIgnore(await api.gitClearGlobalIgnore())
                            if (root) await useGit.getState().refresh(root, true)
                          })
                        }
                      >
                        <Icon name="close" size={14} />
                      </button>
                    ) : null}
                  </div>
                </Row>
              </Card>
              <Card title={t('git.settings.projectConfig')}>
                <Row label={<GitSettingLabel messageKey="git.settings.editLocal" />}>
                  <button
                    className={settingsButton}
                    disabled={savingSection || running || gitBusy || !loaded || !root}
                    onClick={() => editConfig('local')}
                  >
                    <span className="min-w-0 truncate" title={t('common.edit')}>
                      {t('common.edit')}
                    </span>
                  </button>
                </Row>
                <Row label={<GitSettingLabel messageKey="git.settings.editIgnore" />}>
                  <button
                    className={settingsButton}
                    disabled={savingSection || running || gitBusy || !loaded || !root}
                    onClick={() => editConfig('ignore')}
                  >
                    <span className="min-w-0 truncate" title={t('common.edit')}>
                      {t('common.edit')}
                    </span>
                  </button>
                </Row>
              </Card>
            </div>
            {section === 'identity' ? (
              <Card>
                <Row label={<GitSettingLabel messageKey="git.identityMode" />}>
                  <SettingsChoices
                    label={t('git.identityMode')}
                    value={scope}
                    onChange={(value) => {
                      setScope(value)
                    }}
                    disabled={savingSection || running || gitBusy || !loaded || !root}
                    options={[
                      { value: 'global', label: t('git.settings.global') },
                      { value: 'local', label: t('git.settings.project') },
                    ]}
                  />
                </Row>
                {scope === 'local' ? (
                  <Row label={<GitSettingLabel messageKey="git.settings.useGlobal" />}>
                    <Toggle
                      role="switch"
                      ariaLabel={t('git.settings.useGlobal')}
                      value={useGlobal}
                      disabled={savingSection || running || gitBusy || !loaded}
                      onChange={(value) => {
                        editIdentity({ useGlobal: value })
                        setUseGlobal(value)
                      }}
                    />
                  </Row>
                ) : null}
                <div className="space-y-3 px-4 py-3">
                  <label className="block text-xs text-muted">
                    <GitSettingLabel messageKey="git.identityName" />
                    <input
                      aria-label={t('git.identityName')}
                      className={`${inputStyle} mt-1`}
                      value={name}
                      maxLength={200}
                      disabled={
                        savingSection ||
                        running ||
                        gitBusy ||
                        !loaded ||
                        (scope === 'local' && useGlobal)
                      }
                      onChange={(event) => {
                        editIdentity({ name: event.target.value })
                        setName(event.target.value)
                      }}
                    />
                  </label>
                  <label className="block text-xs text-muted">
                    <GitSettingLabel messageKey="git.identityEmail" />
                    <input
                      aria-label={t('git.identityEmail')}
                      className={`${inputStyle} mt-1`}
                      value={email}
                      type="email"
                      maxLength={320}
                      disabled={
                        savingSection ||
                        running ||
                        gitBusy ||
                        !loaded ||
                        (scope === 'local' && useGlobal)
                      }
                      onChange={(event) => {
                        editIdentity({ email: event.target.value })
                        setEmail(event.target.value)
                      }}
                    />
                  </label>
                </div>
              </Card>
            ) : null}
            {section === 'remotes' ? (
              <Card title={t('git.settings.projectHint')}>
                {remotes.map((remote) => (
                  <Row key={remote.name} label={<span title={remote.url}>{remote.name}</span>}>
                    <div className="flex gap-1">
                      <button
                        className={settingsButton}
                        disabled={savingSection || running || gitBusy}
                        onClick={() => {
                          setOldRemote(remote.name)
                          setRemoteName(remote.name)
                          setUrl(remote.url)
                        }}
                      >
                        <span className="min-w-0 truncate" title={t('common.edit')}>
                          {t('common.edit')}
                        </span>
                      </button>
                      <button
                        className={`${settingsButton} text-danger`}
                        disabled={savingSection || running || gitBusy}
                        onClick={() =>
                          void run(async () => {
                            if (
                              !root ||
                              !(await useUi.getState().confirm({
                                title: t('git.settings.removeRemote'),
                                message: t('git.settings.removeRemoteConfirm', {
                                  name: remote.name,
                                }),
                                danger: true,
                              }))
                            )
                              return
                            await api.gitRemoveRemote(root, remote.name)
                            setRemotes(await api.gitRemotes(root))
                            useGit.getState().invalidateBranches(root)
                          })
                        }
                      >
                        <span className="min-w-0 truncate" title={t('common.delete')}>
                          {t('common.delete')}
                        </span>
                      </button>
                    </div>
                  </Row>
                ))}
                <div className="space-y-3 px-4 py-3">
                  <label className="block text-xs text-muted">
                    <GitSettingLabel messageKey="git.settings.remoteName" />
                    <input
                      aria-label={t('git.settings.remoteName')}
                      className={`${inputStyle} mt-1`}
                      value={remoteName}
                      disabled={savingSection || running || gitBusy || !loaded || !root}
                      onChange={(event) => {
                        remoteTouched.current = true
                        setRemoteName(event.target.value)
                      }}
                    />
                  </label>
                  <label className="block text-xs text-muted">
                    <GitSettingLabel messageKey="git.settings.remoteUrl" />
                    <input
                      aria-label={t('git.settings.remoteUrl')}
                      className={`${inputStyle} mt-1`}
                      value={url}
                      disabled={savingSection || running || gitBusy || !loaded || !root}
                      onChange={(event) => {
                        remoteTouched.current = true
                        setUrl(event.target.value)
                      }}
                    />
                  </label>
                </div>
              </Card>
            ) : null}
          </fieldset>
          <div className="flex shrink-0 justify-end gap-2 border-t border-line px-4 py-3">
            <button
              className={settingsButton}
              disabled={savingSection || running || gitBusy}
              onClick={onClose}
            >
              <span className="min-w-0 truncate" title={t('common.close')}>
                {t('common.close')}
              </span>
            </button>
            <button
              className={`${settingsButton} git-button-primary`}
              disabled={savingSection || running || gitBusy || !loaded}
              onClick={() => void saveSection()}
            >
              <span className="min-w-0 truncate" title={t('common.save')}>
                {t('common.save')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </GitSettingsSaveContext.Provider>
  )
}

function useCurrentGitRoot() {
  const roots = useWorkspace((s) => s.roots),
    active = useWorkspace((s) => s.activeRootId)
  const root = roots.find((node) => node.id === active && node.isGitRepo)
  const status = useGit((s) => (root ? s.statuses[root.id] : undefined))
  return status?.isRepo ? root : undefined
}
export function GitHeaderRemote() {
  const t = useT(),
    root = useCurrentGitRoot()
  return (
    <button
      type="button"
      aria-label={t('git.viewRemote')}
      data-tip={t('git.viewRemote')}
      disabled={!root}
      title={t('git.viewRemote')}
      onClick={() => {
        if (root) void openRemoteRepository(root.id)
      }}
      className="ml-auto mr-[1px] flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon name="eye" size={13} />
    </button>
  )
}

export function GitHeaderSettings() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const root = useCurrentGitRoot()
  if (!root) return null
  return (
    <>
      <button
        aria-label={t('git.settings.title')}
        data-tip={t('git.settings.title')}
        title={t('git.settings.title')}
        onClick={() => setOpen(true)}
        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
      >
        <Icon name="settings" size={14} />
      </button>
      {open ? (
        <GitSettings key={root?.id} root={root?.id ?? null} onClose={() => setOpen(false)} />
      ) : null}
    </>
  )
}

export function GitHeaderGraph() {
  const t = useT(),
    root = useCurrentGitRoot()
  if (!root) return null
  return (
    <button
      type="button"
      aria-label={t('git.graph.title')}
      data-tip={t('git.graph.title')}
      disabled={!root}
      title={t('git.graph.title')}
      onClick={() => {
        if (root) useTabs.getState().openGitGraph(root.id)
      }}
      className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-accent/10 text-accent hover:bg-accent/20 disabled:opacity-40"
    >
      <Icon name="git-graph" size={14} />
    </button>
  )
}
