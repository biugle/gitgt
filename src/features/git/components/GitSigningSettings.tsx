import { SettingsSave } from './GitSettingsSave'
import { useEffect, useState } from 'react'
import { api, errorText, type GitSigningConfig, type GitSigningKey } from '../lib/ipc'
import { absoluteTime } from '../lib/format'
import { useT } from '../i18n'
import { useGit } from '../store/git'
import { logGitError } from '../lib/gitErrors'
import {
  Card,
  Row,
  SettingsChoices,
  settingsInput,
  settingsButton,
  settingsPicker,
} from './SettingsControls'
import { Picker } from './Picker'

export function GitSigningSettings({ root }: { root: string | null }) {
  const t = useT()
  const [scope, setScope] = useState<'local' | 'global'>(root ? 'local' : 'global')
  const [config, setConfig] = useState<GitSigningConfig | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [keys, setKeys] = useState<GitSigningKey[]>([])
  const [keyError, setKeyError] = useState('')
  const gitBusy = useGit((s) => Boolean(s.busy))
  const target = scope === 'local' ? root : null
  useEffect(() => {
    let alive = true
    const id = `signing:${crypto.randomUUID()}`
    setConfig(null)
    setError('')
    void api
      .gitSigningConfig(target, id)
      .then((value) => {
        if (alive) setConfig(value)
      })
      .catch((error) => {
        if (alive) {
          logGitError(error, target ?? '', t('git.signing.title'))
          setError(errorText(error))
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [target])
  useEffect(() => {
    if (config?.format !== 'openpgp') {
      setKeys([])
      setKeyError('')
      return
    }
    let alive = true
    const id = `signing-keys:${crypto.randomUUID()}`
    setKeys([])
    setKeyError('')
    void api
      .gitSigningKeys(target, id)
      .then((value) => {
        if (alive) setKeys(value)
      })
      .catch((error) => {
        if (alive) {
          logGitError(error, target ?? '', t('git.signing.title'))
          setKeyError(`${t('git.signing.toolUnavailable')} ${errorText(error)}`)
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [target, config?.format])
  const selectedKey = keys.find(
    (key) =>
      config?.key &&
      key.fingerprint.toUpperCase().endsWith(config.key.replace(/^0x/i, '').toUpperCase()),
  )
  const save = async (inherit = false) => {
    if (!config || saving || useGit.getState().busy) return false
    if (!inherit && selectedKey && !selectedKey.usable)
      return { error: t('git.signing.keyUnavailable') }
    setSaving(true)
    setError('')
    try {
      setConfig(await api.gitSetSigningConfig(target, config, inherit))
      window.dispatchEvent(new Event('gitgt:signing-changed'))
      return true
    } catch (error) {
      logGitError(error, target ?? '', t('git.signing.title'))
      if (!inherit) return { error: errorText(error) }
      setError(errorText(error))
      return false
    } finally {
      setSaving(false)
    }
  }
  return (
    <Card title={t('git.signing.title')}>
      <Row label={t('git.settings.configScope')}>
        <SettingsChoices
          label={t('git.settings.configScope')}
          value={scope}
          disabled={saving || gitBusy}
          onChange={setScope}
          options={[
            ...(root ? [{ value: 'local' as const, label: t('git.settings.project') }] : []),
            { value: 'global', label: t('git.settings.global') },
          ]}
        />
      </Row>
      {config ? (
        <fieldset disabled={saving || gitBusy} className="m-0 min-w-0 border-0 p-0">
          <Row label={t('git.signing.format')}>
            <Picker
              hideLabel
              label={t('git.signing.format')}
              value={config.format}
              className={settingsPicker}
              onPick={(format) => setConfig({ ...config, format, program: '' })}
              options={[
                { id: 'openpgp', label: 'OpenPGP' },
                { id: 'ssh', label: 'SSH' },
              ]}
            />
          </Row>
          <Row label={t('git.signing.key')}>
            <div className="flex w-[320px] max-w-[55vw] min-w-0 flex-col gap-2">
              {config.format === 'openpgp' && keys.length ? (
                <Picker
                  hideLabel
                  searchable
                  label={t('git.signing.keys')}
                  buttonLabel={t('git.signing.keys')}
                  value={selectedKey?.fingerprint ?? ''}
                  className={`${settingsPicker} w-full`}
                  onPick={(key) => setConfig({ ...config, key })}
                  options={[
                    { id: '', label: t('git.signing.manual') },
                    ...keys.map((key) => ({
                      id: key.fingerprint,
                      label: `${key.user || key.id} · ${key.id}`,
                    })),
                  ]}
                />
              ) : null}
              <input
                aria-label={t('git.signing.key')}
                className={settingsInput}
                value={config.key}
                maxLength={2048}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setConfig({ ...config, key: event.target.value })}
              />
            </div>
          </Row>
          {selectedKey ? (
            <div className="border-b border-line px-4 py-3 text-xs">
              {[
                [t('git.signing.user'), selectedKey.user],
                [t('git.signing.type'), selectedKey.algorithm],
                [t('git.signing.key'), selectedKey.fingerprint],
                [t('git.signing.created'), absoluteTime(selectedKey.created)],
                [
                  t('git.signing.expires'),
                  selectedKey.expires ? absoluteTime(selectedKey.expires) : t('git.signing.never'),
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex min-w-0 justify-between gap-4 py-1">
                  <span className="shrink-0 text-muted">{label}</span>
                  <span className="min-w-0 truncate select-text text-right" title={value}>
                    {value}
                  </span>
                </div>
              ))}
              {!selectedKey.usable ? (
                <p className="mt-2 text-danger">{t('git.signing.keyUnavailable')}</p>
              ) : null}
            </div>
          ) : null}
          <Row label={t('git.signing.program')}>
            <input
              aria-label={t('git.signing.program')}
              className={`${settingsInput} w-[320px] max-w-[55vw]`}
              value={config.program}
              maxLength={4096}
              placeholder={config.format === 'ssh' ? 'ssh-keygen' : 'gpg'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setConfig({ ...config, program: event.target.value })}
            />
          </Row>

          <div className="flex justify-end gap-2 px-4 py-3">
            {target ? (
              <button type="button" className={settingsButton} onClick={() => void save(true)}>
                {t('git.signing.useGlobal')}
              </button>
            ) : null}
            <SettingsSave
              key={target}
              action={() => save()}
              draft={JSON.stringify([config.format, config.key.trim(), config.program.trim()])}
            />
          </div>
        </fieldset>
      ) : !error ? (
        <p className="text-xs text-muted">{t('branch.loading')}</p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 break-words text-xs text-danger">
          {error}
        </p>
      ) : null}
      {keyError ? (
        <p role="status" className="px-4 py-2 text-xs text-muted">
          {keyError}
        </p>
      ) : null}
    </Card>
  )
}
