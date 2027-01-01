import { isCompositionKey } from '../../../shared/keyboard'
import { SettingsSave } from './GitSettingsSave'
import { useT } from '../i18n'
import { useEffect, useState } from 'react'
import { useSettings } from '../store/settings'
import limits from '../lib/gitPreviewLimits.json'
import { Card, Row, Toggle, settingsInput } from './SettingsControls'

function PreviewNumber({
  value,
  min,
  max,
  label,
  onSave,
}: {
  value: number
  min: number
  max: number
  label: string
  onSave: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const save = () => {
    const parsed = draft.trim() ? Number(draft) : value
    const next = Number.isFinite(parsed) ? Math.round(Math.min(max, Math.max(min, parsed))) : value
    setDraft(String(next))
    if (next !== value) onSave(next)
  }
  return (
    <input
      type="number"
      aria-label={label}
      className={`${settingsInput.replace('w-full', '')} w-24 text-right`}
      min={min}
      max={max}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (isCompositionKey(event.nativeEvent)) return
        if (event.key === 'Enter') {
          event.preventDefault()
          save()
        }
        if (event.key === 'Escape') setDraft(String(value))
      }}
    />
  )
}

export function GitPreviewSettings() {
  const t = useT(),
    settings = useSettings()
  const [highlight, setHighlight] = useState(settings.gitSyntaxHighlight)
  const [bytes, setBytes] = useState(settings.gitDiffPreviewBytes),
    [lines, setLines] = useState(settings.gitDiffPreviewLines),
    [images, setImages] = useState(settings.gitImagePreviewBytes)

  return (
    <Card title={t('git.preview.title')}>
      <Row label={t('git.preview.size')}>
        <label className="flex items-center gap-2 text-xs text-muted">
          <PreviewNumber
            label={t('git.preview.size')}
            min={limits.bytes.min / 1024}
            max={limits.bytes.max / 1024}
            value={bytes / 1024}
            onSave={(value) => setBytes(value * 1024)}
          />
          KB
        </label>
      </Row>
      <Row label={t('git.preview.lines')}>
        <PreviewNumber
          label={t('git.preview.lines')}
          min={limits.lines.min}
          max={limits.lines.max}
          value={lines}
          onSave={(value) => setLines(value)}
        />
      </Row>
      <Row label={t('git.preview.imageSize')}>
        <label className="flex items-center gap-2">
          <PreviewNumber
            label={t('git.preview.imageSize')}
            min={1}
            max={8192}
            value={images / 1024}
            onSave={(value) => setImages(value * 1024)}
          />
          KB
        </label>
      </Row>
      <Row label={t('显示语法高亮按钮')}>
        <Toggle
          role="switch"
          ariaLabel={t('显示语法高亮按钮')}
          value={highlight}
          onChange={setHighlight}
        />
      </Row>
      <SettingsSave
        draft={JSON.stringify([bytes, lines, images, highlight])}
        action={() =>
          settings.patch(
            {
              gitDiffPreviewBytes: bytes,
              gitDiffPreviewLines: lines,
              gitImagePreviewBytes: images,
              gitSyntaxHighlight: highlight,
            },
            { notifyOnError: false },
          )
        }
      />
    </Card>
  )
}
