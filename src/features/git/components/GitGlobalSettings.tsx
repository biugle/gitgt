import { SettingsSave } from './GitSettingsSave'
import configDefaults from '../../../shared/git-config-defaults.json'
import { useEffect, useState } from 'react'
import { api, errorCode, type GitGlobalConfiguration } from '../lib/ipc'
import { useT, type MessageKey } from '../i18n'
import { useUi } from '../store/ui'
import { useGit, waitForIndexQueue } from '../store/git'
import { reportGitError } from '../lib/gitErrors'
import {
  Card,
  Toggle,
  Row,
  SettingsChoices,
  settingsButton,
  settingsInput,
} from './SettingsControls'

const common: [string, MessageKey][] = [
  ['gitgt.mergeAutoCommit', 'git.settings.mergeAutoCommit'],
  ['merge.log', 'git.settings.mergeLog'],
  ['merge.ff', 'git.config.noFastForward'],
  ['pull.rebase', 'git.settings.pullRebase'],
  ['gitgt.fetchAllRemotes', 'git.fetch.all'],
  ['fetch.prune', 'git.fetch.prune'],
  ['gitgt.fetchTags', 'git.fetch.tags'],
  ['gitgt.refreshFetchAll', 'git.settings.refreshFetchAll'],
  ['rerere.enabled', 'git.settings.rerere'],
  ['core.autocrlf', 'git.settings.autocrlf'],
  ['submodule.recurse', 'git.config.submoduleRecurse'],
  ['gitgt.checkSubmodules', 'git.config.checkSubmodules'],
]
const advanced: [string, MessageKey][] = [
  ['core.ignorecase', 'git.config.ignorecase'],
  ['core.longpaths', 'git.config.longpaths'],
  ['http.sslVerify', 'git.config.sslVerify'],
  ['core.protectNTFS', 'git.config.protectNtfs'],
]
export function GitGlobalSettings({ root }: { root: string | null }) {
  const t = useT(),
    busy = useGit((s) => Boolean(s.busy))
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [section, setSection] = useState<'common' | 'aliases' | 'advanced'>('common')
  const [data, setData] = useState<GitGlobalConfiguration | null>(null),
    [refresh, setRefresh] = useState(0),
    [running, setRunning] = useState(false)
  const [alias, setAlias] = useState(''),
    [command, setCommand] = useState(''),
    [base, setBase] = useState(''),
    [prefix, setPrefix] = useState(''),
    [scope, setScope] = useState<'global' | 'system'>('global')
  useEffect(() => {
    let alive = true
    const id = `global-config:${crypto.randomUUID()}`
    void api
      .gitGlobalConfiguration(id)
      .then((data) => {
        if (alive) setData(data)
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled')
          reportGitError(error, '', t('git.settings.globalOptions'))
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [refresh])
  const run = async (operation: () => Promise<unknown>, warning?: string) => {
    if (running || useGit.getState().busy) return false
    if (
      warning &&
      !(await useUi.getState().confirm({
        title: t('git.config.confirm'),
        message: warning,
        danger: true,
        confirmText: t('common.save'),
      }))
    )
      return 'cancelled' as const
    setRunning(true)
    useGit.getState().setBusy('settings')
    try {
      if (root) await waitForIndexQueue(root)
      await operation()
      setRefresh((value) => value + 1)
      return true
    } catch (error) {
      reportGitError(error, '', t('git.settings.globalOptions'))
      return false
    } finally {
      setRunning(false)
      useGit.getState().setBusy(null)
    }
  }
  const locked = running || busy
  const choice = (key: string, label: MessageKey) => {
    const targetScope = key === 'core.longpaths' ? scope : 'global'
    const draftKey = `${key}|${targetScope}`
    const value =
      draft[draftKey] ??
      (key === 'core.longpaths' && scope === 'system'
        ? (data?.systemLongpaths ?? '')
        : data?.options[key] ||
          (configDefaults as Record<string, string>)[key] ||
          (key === 'core.protectNTFS' ? 'true' : 'false'))
    const inverted = key === 'merge.ff' || key === 'http.sslVerify'
    const enabled = inverted
      ? ['false', 'no', 'off', '0'].includes(value)
      : ['true', 'yes', 'on', '1', 'input', 'merges', 'interactive', 'preserve'].includes(value) ||
        /^[1-9]\d*$/.test(value)
    return (
      <Row key={key} label={<span title={t(label)}>{t(label)}</span>}>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {key === 'core.longpaths' ? (
            <SettingsChoices
              label={t('git.config.scope')}
              value={scope}
              disabled={locked}
              onChange={setScope}
              options={[
                { value: 'global', label: t('git.settings.global') },
                { value: 'system', label: t('git.config.system') },
              ]}
            />
          ) : null}
          <Toggle
            role="switch"
            ariaLabel={t(label)}
            value={enabled}
            disabled={locked}
            onChange={(enabled) =>
              setDraft((draft) => ({ ...draft, [draftKey]: String(inverted ? !enabled : enabled) }))
            }
          />
        </div>
      </Row>
    )
  }
  const saveAll = async () => {
    const entries = Object.entries(draft)
    if (
      Boolean(alias.trim()) !== Boolean(command.trim()) ||
      Boolean(base.trim()) !== Boolean(prefix.trim())
    )
      return { error: t('git.settings.saveIncomplete') }
    if (!entries.length && !alias.trim() && !base.trim()) return true
    const warning = entries.some(
      ([key, value]) => value === 'false' && key.startsWith('http.sslVerify|'),
    )
      ? t('git.config.sslWarning')
      : entries.some(([key, value]) => value === 'false' && key.startsWith('core.protectNTFS|'))
        ? t('git.config.ntfsWarning')
        : entries.some(([key]) => key.endsWith('|system'))
          ? t('git.config.systemWarning')
          : command.trim().startsWith('!')
            ? t('git.config.aliasWarning')
            : undefined
    return await run(async () => {
      for (const [entry, value] of entries) {
        const [key, scope] = entry.split('|')
        await api.gitSetGlobalOption(key, value, scope as 'global' | 'system')
      }
      if (alias.trim() && command.trim()) {
        await api.gitEditGlobalEntry(`alias.${alias.trim()}`, command.trim())
        setAlias('')
        setCommand('')
      }
      if (base && prefix) {
        await api.gitEditGlobalEntry(`url.${base}.insteadOf`, prefix)
        setBase('')
        setPrefix('')
      }
      setDraft({})
    }, warning)
  }
  const numeric: [string, MessageKey][] = [
    ['http.postBuffer', 'git.config.postBuffer'],
    ['lfs.concurrenttransfers', 'git.config.lfsConcurrent'],
    ['lfs.fetchrecentrefsdays', 'git.config.lfsRefDays'],
    ['lfs.fetchrecentcommitsdays', 'git.config.lfsCommitDays'],
  ]
  return (
    <>
      <SettingsSave action={saveAll} />
      <div className="mb-4 overflow-x-auto">
        <SettingsChoices
          label={t('git.settings.globalOptions')}
          value={section}
          onChange={setSection}
          className="max-w-none flex-nowrap justify-start"
          options={(['common', 'aliases', 'advanced'] as const).map((value) => ({
            value,
            label: t(`git.config.${value}`),
          }))}
        />
      </div>
      {!data ? (
        <p className="p-4 text-xs text-muted">{t('diff.loading')}</p>
      ) : section === 'common' ? (
        <>
          <Card>{common.map(([key, label]) => choice(key, label))}</Card>
          <Card title={t('git.config.largeFiles')}>
            {numeric.map(([key, label]) => {
              const bytes = key === 'http.postBuffer',
                raw =
                  draft[`${key}|global`] ??
                  data.options[key] ??
                  (configDefaults as Record<string, string>)[key] ??
                  ''
              const factor = bytes ? 1024 * 1024 : 1
              const defaultValue = Number((configDefaults as Record<string, string>)[key]) / factor
              return (
                <Row key={key} label={t(label)}>
                  <label className="flex items-center gap-2">
                    <input
                      aria-label={t(label)}
                      className={`${settingsInput.replace('w-full', '')} w-28 text-right`}
                      type="number"
                      min={bytes || key === 'lfs.concurrenttransfers' ? 1 : 0}
                      max={bytes ? 1024 : key === 'lfs.concurrenttransfers' ? 32 : 365}
                      step={bytes ? 'any' : 1}
                      placeholder={String(defaultValue)}
                      value={raw ? Number(raw) / factor : ''}
                      disabled={locked}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          [`${key}|global`]: event.target.value
                            ? String(Math.round(Number(event.target.value) * factor))
                            : '',
                        }))
                      }
                    />
                    <span className="min-w-8 text-xs text-muted">
                      {bytes
                        ? 'MB'
                        : key === 'lfs.concurrenttransfers'
                          ? t('git.config.countUnit')
                          : t('git.config.daysUnit')}
                    </span>
                  </label>
                </Row>
              )
            })}
          </Card>
        </>
      ) : section === 'aliases' ? (
        <>
          <Card>
            {data.aliases.map((entry) => (
              <Row
                key={entry.key}
                label={
                  <button
                    className="text-left font-mono"
                    onClick={() => {
                      setAlias(entry.key.slice(6))
                      setCommand(entry.value)
                    }}
                  >
                    {entry.key.slice(6)}
                  </button>
                }
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    title={entry.value}
                    className="max-w-[300px] truncate font-mono text-xs text-muted"
                  >
                    {entry.value}
                  </span>
                  <button
                    className={`${settingsButton} text-danger`}
                    disabled={locked}
                    onClick={() =>
                      void run(() => api.gitEditGlobalEntry(entry.key, entry.value, true))
                    }
                  >
                    {t('common.delete')}
                  </button>
                </div>
              </Row>
            ))}
          </Card>
          <Card>
            <div className="space-y-3 px-4 py-3">
              <label className="block text-xs text-muted">
                {t('git.config.aliasName')}
                <input
                  className={`${settingsInput} mt-1`}
                  value={alias}
                  disabled={locked}
                  onChange={(event) => setAlias(event.target.value)}
                  placeholder="cm"
                />
              </label>
              <label className="block text-xs text-muted">
                {t('git.config.aliasCommand')}
                <input
                  className={`${settingsInput} mt-1`}
                  value={command}
                  disabled={locked}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder="commit"
                />
              </label>
            </div>
          </Card>
        </>
      ) : (
        <>
          <Card>{advanced.map(([key, label]) => choice(key, label))}</Card>
          <Card title={t('git.config.rewrites')}>
            {data.rewrites.map((entry, index) => (
              <Row
                key={`${entry.key}:${index}`}
                label={
                  <span className="break-all font-mono text-xs">
                    {entry.value} → {entry.key.slice(4, -10)}
                  </span>
                }
              >
                <button
                  className={`${settingsButton} text-danger`}
                  disabled={locked}
                  onClick={() =>
                    void run(() => api.gitEditGlobalEntry(entry.key, entry.value, true))
                  }
                >
                  {t('common.delete')}
                </button>
              </Row>
            ))}
            <div className="space-y-3 px-4 py-3">
              <label className="block text-xs text-muted">
                {t('git.config.oldPrefix')}
                <input
                  className={`${settingsInput} mt-1`}
                  value={prefix}
                  disabled={locked}
                  onChange={(event) => setPrefix(event.target.value)}
                  placeholder="git://"
                />
              </label>
              <label className="block text-xs text-muted">
                {t('git.config.newPrefix')}
                <input
                  className={`${settingsInput} mt-1`}
                  value={base}
                  disabled={locked}
                  onChange={(event) => setBase(event.target.value)}
                  placeholder="https://"
                />
              </label>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
