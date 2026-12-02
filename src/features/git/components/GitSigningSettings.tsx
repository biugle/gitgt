import { SettingsSave } from './GitSettingsSave'
import { useEffect, useState } from 'react'
import { api, errorText, type GitSigningConfig } from '../lib/ipc'
import { useT } from '../i18n'
import { useGit } from '../store/git'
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
        if (alive) setError(errorText(error))
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [target])
  const save = async (inherit = false) => {
    if (!config || saving || gitBusy) return false
    setSaving(true)
    setError('')
    try {
      setConfig(await api.gitSetSigningConfig(target, config, inherit))
      window.dispatchEvent(new Event('gitgt:signing-changed'))
      return true
    } catch (error) {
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
          </Row>
          <Row label={t('git.signing.program')}>
            <input
              aria-label={t('git.signing.program')}
              className={settingsInput}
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
            <SettingsSave action={() => save()} />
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
    </Card>
  )
}
