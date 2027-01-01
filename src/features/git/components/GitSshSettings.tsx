import { ConfigFileEdit } from './ConfigFileEdit'
import { SettingsSave } from './GitSettingsSave'
import { useEffect, useId, useState } from 'react'
import { api, type GitSshInfo } from '../lib/ipc'
import { useT } from '../i18n'
import { useUi } from '../store/ui'
import { useSettings } from '../store/settings'
import { Card, HelpTip, settingsButton, settingsInput } from './SettingsControls'
import { reportGitError } from '../lib/gitErrors'
import { Icon } from './Icon'

function SshPath({ label, path, note }: { label: string; path?: React.ReactNode; note?: string }) {
  return (
    <div className="contents">
      <dt>{label}</dt>
      <dd className="min-w-0 select-text break-all">
        {path && (
          <span className="font-mono text-fg/85" dir="ltr">
            {path}
          </span>
        )}
        {note && <span className={path ? 'ml-2' : ''}>{note}</span>}
      </dd>
    </div>
  )
}

function SshFileField({
  kind,
  value,
  placeholder,
  disabled,
  onChange,
  onBrowse,
}: {
  kind: 'key' | 'config'
  value: string
  placeholder: string
  disabled: boolean
  onChange: (path: string) => void
  onBrowse: () => void
}) {
  const t = useT()
  const builtinEditor = useSettings((s) => s.builtinTextEditor)
  const id = useId()
  const key = kind === 'key'
  const label = t(key ? 'git.ssh.keyFile' : 'git.ssh.configFile')
  const clear = t(key ? 'git.ssh.clearKey' : 'git.ssh.clearConfig')
  return (
    <div className="text-xs text-muted">
      <div className="flex items-center gap-1">
        <label htmlFor={id}>{label}</label>
        <HelpTip label={label} text={t(key ? 'SSH密钥文件说明' : 'SSH配置文件说明')} />
      </div>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          aria-label={label}
          className={`${settingsInput} min-w-0 flex-1 font-mono`}
          maxLength={4096}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className={`${settingsButton} shrink-0`}
          disabled={disabled}
          onClick={onBrowse}
        >
          {t(builtinEditor && value ? '更新' : 'git.ssh.browse')}
        </button>
        {value && (
          <button
            type="button"
            className={`${settingsButton.replace('px-3', 'px-0')} w-7 shrink-0`}
            disabled={disabled}
            title={clear}
            aria-label={clear}
            onClick={() => onChange('')}
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
    </div>
  )
}

export function GitSshSettings({
  root,
  info,
  locked,
  run,
}: {
  root: string | null
  info: GitSshInfo
  locked: boolean
  run: (operation: () => Promise<unknown>) => Promise<boolean>
}) {
  const t = useT()
  const [keyPath, setKeyPath] = useState(''),
    [configPath, setConfigPath] = useState('')
  const [choosing, setChoosing] = useState(false)
  const unavailable = locked || choosing
  const current = info.global
  // The editable fields are drafts. Only show resolved paths from the last native read.
  const paths = !info.environmentOverride ? current.paths : null
  const config = paths && (paths.configPath || info.configPath)
  const agentMessage =
    info.agentStatus === 'empty'
      ? t('SSH代理无密钥')
      : info.agentStatus === 'unavailable'
        ? t('SSH代理未连接')
        : info.agentStatus === 'unknown'
          ? t('SSH代理状态未知')
          : t('git.settings.noKeys')
  useEffect(() => {
    setKeyPath(current.paths?.keyPath ?? '')
    setConfigPath(current.paths?.configPath ?? '')
  }, [current.command])
  const choose = async (key: boolean) => {
    if (unavailable) return
    setChoosing(true)
    try {
      const path = await api.chooseFile(t(key ? 'git.ssh.keyFile' : 'git.ssh.configFile'))
      if (typeof path === 'string') {
        if (key) setKeyPath(path)
        else setConfigPath(path)
      }
    } catch (error) {
      reportGitError(error, root ?? '', t('git.settings.sshConfig'))
    } finally {
      setChoosing(false)
    }
  }
  const save = async (reset = false) => {
    if (
      current.paths === null &&
      !(await useUi
        .getState()
        .confirm({ title: t('git.config.confirm'), message: t('git.ssh.replaceCustom') }))
    )
      return 'cancelled' as const
    return await run(() =>
      api.gitSetSshPaths(
        { keyPath: reset ? '' : keyPath, configPath: reset ? '' : configPath },
        current.command,
      ),
    )
  }
  const changed =
    keyPath !== (current.paths?.keyPath ?? '') || configPath !== (current.paths?.configPath ?? '')
  return (
    <>
      <Card title={t('git.settings.sshConfig')}>
        <div className="space-y-3 px-4 py-3">
          <SshFileField
            kind="key"
            value={keyPath}
            disabled={unavailable}
            placeholder={t('git.ssh.defaultKey')}
            onChange={setKeyPath}
            onBrowse={() => void choose(true)}
          />
          <SshFileField
            kind="config"
            value={configPath}
            disabled={unavailable}
            placeholder={current.paths?.configPath ? '~/.ssh/config' : info.configPath}
            onChange={setConfigPath}
            onBrowse={() => void choose(false)}
          />
          {current.paths === null ? (
            <p className="text-xs text-warning">{t('git.ssh.replaceCustom')}</p>
          ) : null}
          {info.environmentOverride ? (
            <p className="text-xs text-warning">{t('git.ssh.environmentOverride')}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              className={settingsButton}
              disabled={unavailable || !current.command}
              onClick={() => void save(true)}
            >
              {t('git.ssh.useDefault')}
            </button>
            <SettingsSave
              action={async () => {
                if (!changed) return true
                if (choosing) return false
                return await save()
              }}
            />
          </div>
        </div>
      </Card>
      <Card title={t('git.ssh.effective')} help={t('有效SSH说明')}>
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 px-4 py-3 text-xs text-muted">
          <SshPath
            label={t('SSH程序')}
            path={info.executablePath}
            note={!info.executablePath ? t('无法确认路径') : undefined}
          />
          {config && (
            <SshPath
              label={t('SSH配置文件路径')}
              path={
                <ConfigFileEdit
                  scope="ssh"
                  name={config}
                  root={root}
                  disabled={unavailable || configPath !== (current.paths?.configPath ?? '')}
                  onSaved={() => void run(async () => {})}
                />
              }
              note={info.configExists === false ? t('未找到配置文件') : undefined}
            />
          )}
          {paths?.keyPath && <SshPath label={t('git.ssh.keyFile')} path={paths.keyPath} />}
        </dl>
        {info.hosts.map((host) => (
          <div key={host.host} className="border-t border-line-soft px-4 py-3 text-xs">
            <p className="font-semibold text-fg">
              {host.host}
              {info.hostsStatic && (
                <span className="ml-2 font-normal text-muted">{t('git.settings.sshConfig')}</span>
              )}
            </p>
            <dl className="mt-2 grid grid-cols-[110px_1fr] gap-1 text-muted">
              {Object.entries(host)
                .filter(([key]) => key !== 'host')
                .map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt>{key}</dt>
                    <dd className="select-text whitespace-pre-wrap break-all font-mono text-fg/85">
                      {value}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </Card>
      <Card title={t('git.settings.keys')} help={t('SSH代理说明')}>
        <div className="select-text space-y-1.5 px-4 py-3 text-xs text-muted">
          {info.agentSocket && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4">
              <SshPath label={t('SSH代理地址')} path={info.agentSocket} />
            </dl>
          )}
          {info.keys.length
            ? info.keys.map((key) => (
                <p className="break-all font-mono" key={key}>
                  {key}
                </p>
              ))
            : agentMessage}
        </div>
      </Card>
    </>
  )
}
