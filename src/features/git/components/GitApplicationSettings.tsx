import { SettingsSave } from './GitSettingsSave'
import { useState } from 'react'
import { useT, LOCALES, LOCALE_LABELS } from '../i18n'
import { useSettings } from '../store/settings'
import { api as shellApi } from '../../../lib/api'
import {
  Card,
  Row,
  Toggle,
  settingsButton,
  settingsInput,
  settingsPicker,
} from './SettingsControls'
import { Picker } from './Picker'
import { Icon } from './Icon'
import { reportGitError } from '../lib/gitErrors'

export function GitApplicationSettings() {
  const t = useT(),
    settings = useSettings()
  const [enabled, setEnabled] = useState(settings.gitAutoRefresh)
  const [interval, setInterval] = useState(String(settings.gitRefreshIntervalSeconds))
  const [directory, setDirectory] = useState(settings.defaultCloneDirectory)
  const [language, setLanguage] = useState(settings.gitLocale)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    const result = await settings.patch(
      {
        gitAutoRefresh: enabled,
        gitRefreshIntervalSeconds: Math.max(5, Math.min(3600, Number(interval) || 30)),
        defaultCloneDirectory: directory.trim(),
        gitLocale: language,
      },
      { notifyOnError: false },
    )
    setSaving(false)
    return result
  }
  return (
    <Card>
      <Row label={t('git.settings.autoStatus')}>
        <Toggle
          role="switch"
          ariaLabel={t('git.settings.autoStatus')}
          value={enabled}
          onChange={setEnabled}
          disabled={saving}
        />
      </Row>
      <Row label={t('git.settings.language')}>
        <Picker
          label={t('git.settings.language')}
          buttonLabel={t('git.settings.language')}
          hideLabel
          value={language}
          onPick={setLanguage}
          disabled={saving}
          className={`${settingsPicker} w-52`}
          options={[
            { id: 'system', label: t('git.settings.followAppLanguage') },
            ...LOCALES.map((id) => ({ id, label: LOCALE_LABELS[id] })),
          ]}
        />
      </Row>
      <Row label={t('git.settings.refreshInterval')}>
        <label className="flex items-center gap-2">
          <input
            aria-label={t('git.settings.refreshInterval')}
            className={`${settingsInput.replace('w-full', '')} w-24 text-right`}
            type="number"
            min={5}
            max={3600}
            value={interval}
            onChange={(e) => setInterval(e.target.value)}
            disabled={saving}
          />
          s
        </label>
      </Row>
      <Row label={t('git.settings.cloneDirectory')}>
        <div className="flex items-center gap-2">
          <input
            className={`${settingsInput.replace('w-full', '')} w-64`}
            aria-label={t('git.settings.cloneDirectory')}
            value={directory}
            maxLength={4096}
            onChange={(e) => setDirectory(e.target.value)}
            disabled={saving}
          />
          <button
            type="button"
            className={settingsButton}
            aria-label={t('common.open')}
            data-tip={t('common.open')}
            disabled={saving}
            onClick={() =>
              void shellApi
                .chooseDirectory()
                .then((path) => {
                  if (path) setDirectory(path)
                })
                .catch((error) => reportGitError(error, ''))
            }
          >
            <Icon name="folder-open" size={15} />
          </button>
        </div>
      </Row>
      <SettingsSave
        action={save}
        draft={JSON.stringify([enabled, interval, directory, language])}
      />
    </Card>
  )
}
