import { comparisonApi, type GitComparison } from '../lib/gitComparison'
import { useEffect, useState } from 'react'
import { api, errorCode } from '../lib/ipc'
import { useT } from '../i18n'
import { useSettings } from '../store/settings'
import { reportGitError } from '../lib/gitErrors'
import { safeSvg } from '../lib/gitImages'
import { SettingsChoices, settingsButton } from './SettingsControls'

export default function GitImagePreview({
  root,
  rel,
  sha = null,
  parent = null,
  staged = null,
  epoch = 0,
  comparison,
}: {
  root: string
  rel: string
  sha?: string | null
  parent?: string | null
  staged?: boolean | null
  epoch?: number
  comparison?: GitComparison
}) {
  const t = useT(),
    limit = useSettings((s) => s.gitImagePreviewBytes)
  const [images, setImages] = useState<
    | {
        before?: string
        after?: string
        skipped: boolean
      }
    | 'cancelled'
    | null
  >(null)
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState<'split' | 'after'>('split')
  useEffect(() => {
    let alive = true
    const id = `image:${crypto.randomUUID()}`,
      urls: string[] = []
    setImages(null)
    const url = (data: string | null, mime: string) => {
      if (!data) return undefined
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
      const blob = new Blob(
        [mime === 'image/svg+xml' ? safeSvg(new TextDecoder().decode(bytes)) : bytes],
        { type: mime },
      )
      const result = URL.createObjectURL(blob)
      urls.push(result)
      return result
    }
    void (
      comparison
        ? comparisonApi.image(root, id, comparison, rel, limit)
        : api.gitImageComparison(root, id, rel, sha, parent, staged, limit)
    )
      .then((data) => {
        if (!alive) return
        try {
          setImages({
            before: url(data.before.data, data.mime),
            after: url(data.after.data, data.mime),
            skipped: data.before.skipped || data.after.skipped,
          })
        } catch {
          setImages({ skipped: true })
        }
      })
      .catch((error) => {
        if (!alive) return
        if (errorCode(error) === 'git.readCancelled') setImages('cancelled')
        else {
          reportGitError(error, root)
          setImages({ skipped: true })
        }
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [root, rel, sha, parent, staged, limit, epoch, comparison, attempt])
  const image = (url?: string) =>
    url ? (
      <img src={url} alt={rel} className="h-full w-full object-contain" decoding="async" />
    ) : (
      <span className="text-muted">—</span>
    )
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-end border-b border-line px-3 py-2">
        <SettingsChoices
          label={t('diff.view')}
          value={view}
          onChange={setView}
          options={[
            { value: 'split', label: t('diff.split') },
            { value: 'after', label: t('diff.unified') },
          ]}
        />
      </div>
      {!images ? (
        <p className="p-4 text-muted">{t('diff.loading')}</p>
      ) : images === 'cancelled' ? (
        <div role="status" className="m-auto flex items-center gap-2 text-xs text-muted">
          {t('error.git.readCancelled')}
          <button
            type="button"
            className={settingsButton}
            onClick={() => setAttempt((value) => value + 1)}
          >
            {t('common.retry')}
          </button>
        </div>
      ) : (
        <>
          {images.skipped ? (
            <p className="px-3 py-2 text-xs text-muted">{t('diff.previewSkipped')}</p>
          ) : null}
          <div className="relative min-h-0 flex-1 overflow-auto p-3">
            {view === 'split' ? (
              <div className="grid h-full grid-cols-2 gap-3">
                {(['before', 'after'] as const).map((side) => (
                  <figure key={side} className="m-0 flex min-h-0 flex-col">
                    <figcaption className="mb-2 text-xs text-muted">{t(`diff.${side}`)}</figcaption>
                    <div className="flex min-h-0 flex-1 items-center justify-center rounded border border-line bg-panel-alt">
                      {image(images[side])}
                    </div>
                  </figure>
                ))}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded border border-line bg-panel-alt">
                {image(images[view])}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
