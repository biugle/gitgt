import { FilePathTitle } from './GitFilePreviewTitle'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Scratch } from '../../editor/CompareEditor'
import { useT } from '../i18n'
import { api, errorText } from '../lib/ipc'
import limits from '../lib/gitPreviewLimits.json'
import { gitPreviewTooLarge } from '../lib/gitPreview'
import { editorApi, editorReason } from '../lib/editorApi'
import { editorReasonLabel } from '../lib/editorReasonLabel'
import { GitToolDialog } from './GitToolDialog'
import { GitDiffPicker, useDiffLayout, type DiffView } from './GitDiffPicker'
import { GitPatchPreview } from './GitPatchPreview'
import { SyntaxButton } from './usePreviewSyntax'
import type { Language } from '../lib/syntax'
import { ThreeTextDiff } from './ThreeTextDiff'
import { Icon } from './Icon'
import { settingsButton } from './SettingsControls'

const CompareEditor = lazy(() => import('../../editor/CompareEditor'))
const maxBytes = limits.bytes.max
export default function ManualDiffDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const [order, setOrder] = useState([0, 1])
  const [paths, setPaths] = useState<Record<number, string>>({})
  const [languages, setLanguages] = useState<Record<number, Language | undefined>>({})
  const [disabled, setDisabled] = useState<Record<number, boolean>>({})
  const toggle = (id: number) => setDisabled((old) => ({ ...old, [id]: !old[id] }))
  const activeLanguages = order.map((id) => (disabled[id] ? undefined : languages[id]))
  const [mode, setMode] = useState<DiffView>('split')
  const layout = useDiffLayout(mode)
  const [result, setResult] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const editors = useRef(new Map<number, Scratch>())
  const request = useRef('')
  const [ready, setReady] = useState(0)
  const pending = useRef<AbortController | undefined>(undefined)
  const [confirm, setConfirm] = useState<() => void>()
  const triple = order.length === 3
  const label = (id: number) => t('对比文本编号', { n: id + 1 })

  function cancel() {
    if (request.current) void api.gitCancelRead(request.current).catch(() => {})
    request.current = ''
  }
  useEffect(
    () => () => {
      cancel()
      pending.current?.abort()
    },
    [],
  )
  function edit() {
    cancel()
    setBusy(false)
    setError('')
    setResult(undefined)
  }
  function discard(action: () => void, ids = order) {
    if (ids.some((id) => editors.current.get(id)?.read())) setConfirm(() => action)
    else action()
  }
  async function load(index: number) {
    if (pending.current || request.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const selection = await editorApi.select()
      if (!selection) return
      try {
        if (controller.signal.aborted) return
        const file = await editorApi.openSelected(selection.id, controller.signal)
        if (controller.signal.aborted) return
        if (gitPreviewTooLarge(file.text, maxBytes, limits.editorLines)) {
          setError(t('对比文本大小限制', { size: maxBytes / 1024 }))
          return
        }
        editors.current.get(index)?.load(file.text, selection.path)
        setPaths((old) => ({ ...old, [index]: selection.path.split(/[\\/]/).pop()! }))
      } finally {
        await editorApi.finishSelection(selection.id, false)
      }
    } catch (e) {
      const reason = editorReason(e)
      if (!controller.signal.aborted) setError(reason ? editorReasonLabel(reason, e) : errorText(e))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      pending.current = undefined
    }
  }
  async function compare() {
    if (request.current || pending.current || editors.current.size !== order.length) return
    const [base, ...others] = order.map((id) => editors.current.get(id)!.read())
    setBusy(true)
    setError('')
    const patches: string[] = []
    // Serialize the two bounded reads. Never mix the output from different drafts.
    for (const text of others) {
      const id = 'manual-diff:' + crypto.randomUUID()
      request.current = id
      try {
        const patch = await api.compareText(base, text, id)
        if (request.current !== id) return
        if (patch === null) {
          setError(t('diff.previewTooLarge'))
          break
        }
        patches.push(patch)
      } catch (failure) {
        if (request.current !== id) return
        setError(errorText(failure))
        break
      }
    }
    request.current = ''
    setBusy(false)
    if (patches.length === others.length) setResult(patches)
  }
  const columns = triple ? 'grid-cols-3' : 'grid-cols-2'
  return (
    <>
      <div data-manual-diff data-shortcut-dialog className="contents" inert={!!confirm}>
        <GitToolDialog
          title={t('手动文本对比')}
          onClose={() => discard(onClose)}
          wide
          fill
          scroll={false}
          dismissBackdrop={false}
          size={triple ? 'comparison' : 'default'}
          headerNotice={
            busy || error ? (
              <span
                role="status"
                className={
                  error
                    ? 'min-w-0 flex-1 truncate text-xs text-danger'
                    : 'flex-1 text-xs text-muted'
                }
                title={error}
              >
                {error || t('diff.loading')}
              </span>
            ) : undefined
          }
          headerActions={
            result ? (
              !triple && (
                <GitDiffPicker
                  value={mode}
                  onPick={setMode}
                  direction={layout.direction}
                  blame={false}
                />
              )
            ) : (
              <button
                className={settingsButton}
                disabled={busy}
                onClick={() => {
                  if (triple)
                    discard(() => {
                      const id = order[2]
                      setOrder(order.slice(0, 2))
                      setPaths((old) => ({ ...old, [id]: '' }))
                      setLanguages((old) => ({ ...old, [id]: undefined }))
                      setDisabled((old) => ({ ...old, [id]: false }))
                    }, [order[2]])
                  else setOrder([...order, [0, 1, 2].find((id) => !order.includes(id))!])
                }}
              >
                <Icon name={triple ? 'minus' : 'plus'} size={14} />
                {t(triple ? '移除第三份文本' : '添加对比文本')}
              </button>
            )
          }
          footer={
            result ? (
              <button className={settingsButton} onClick={edit}>
                {t('common.edit')}
              </button>
            ) : (
              <button
                className={settingsButton + ' git-button-primary'}
                disabled={busy || ready !== order.length}
                onClick={() => void compare()}
              >
                {t('diff.compare')}
              </button>
            )
          }
        >
          <div className={'grid shrink-0 gap-2 ' + columns}>
            {order.map((id, i) => (
              <div key={id} className="flex min-w-0 items-center gap-1.5 text-muted">
                <span className="flex min-w-0 flex-1 items-center gap-1 font-semibold text-fg">
                  {result && paths[id] ? <FilePathTitle path={paths[id]} /> : label(id)}
                  {i === 0 && triple && <span className="shrink-0"> · {t('对比基准')}</span>}
                </span>
                {result && (
                  <SyntaxButton
                    name={label(id)}
                    supported={!!languages[id]}
                    enabled={!disabled[id] && !!languages[id]}
                    toggle={() => toggle(id)}
                  />
                )}
                {!result && (
                  <>
                    <button
                      className={settingsButton}
                      disabled={busy}
                      onClick={() => void load(id)}
                    >
                      <Icon name="folder-open" size={14} />
                      {t('git.settings.chooseFile')}
                    </button>
                    {i > 0 && (
                      <button
                        className={settingsButton}
                        disabled={busy}
                        aria-label={t('git.compare.swap') + ' · ' + label(id)}
                        data-tip={t('git.compare.swap') + ' · ' + label(order[0])}
                        onClick={() =>
                          setOrder(
                            order.map((value, at) => (at === 0 ? id : at === i ? order[0] : value)),
                          )
                        }
                      >
                        <Icon name="arrows-vertical" className="rotate-90" size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
          <div
            className={'grid min-h-0 flex-1 gap-2 ' + columns}
            style={{ display: result ? 'none' : undefined }}
          >
            <Suspense fallback={<p>{t('diff.loadingFile')}</p>}>
              {order.map((id) => (
                <CompareEditor
                  key={id}
                  paused={!!result}
                  syntax={!disabled[id]}
                  onToggle={() => toggle(id)}
                  onLanguage={(language) =>
                    setLanguages((old) => (old[id] === language ? old : { ...old, [id]: language }))
                  }
                  label={label(id)}
                  limit={maxBytes}
                  onEdit={edit}
                  bind={(editor) => {
                    if (editor) editors.current.set(id, editor)
                    else editors.current.delete(id)
                    setReady(editors.current.size)
                  }}
                />
              ))}
            </Suspense>
          </div>
          {result &&
            (result.every((patch) => !patch) ? (
              <p role="status" className="m-auto text-lg font-semibold text-accent">
                {t('git.compare.same')}
              </p>
            ) : triple ? (
              <ThreeTextDiff patches={result} languages={activeLanguages} />
            ) : (
              <GitPatchPreview
                patch={result[0]}
                manualLanguages={activeLanguages}
                {...layout.patch}
              />
            ))}
        </GitToolDialog>
      </div>
      {confirm && (
        <GitToolDialog
          title={t('未保存的更改')}
          dismissBackdrop={false}
          onClose={() => setConfirm(undefined)}
          closeLabel={t('common.cancel')}
          footer={
            <button
              className={settingsButton + ' text-danger'}
              onClick={() => {
                setConfirm(undefined)
                confirm()
              }}
            >
              {t('不保存')}
            </button>
          }
        >
          {t('丢弃对比草稿')}
        </GitToolDialog>
      )}
    </>
  )
}
