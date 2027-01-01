import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { api, errorCode, type GitConflictStages, type GitFile } from '../lib/ipc'
import { compareStages, stages } from '../lib/conflictStages'
import { useSettings } from '../store/settings'
import { Icon } from './Icon'
import { VirtualList } from './VirtualList'
import './conflictStages.css'

export default function GitConflictStagesView({
  root,
  file,
  currentTitle,
  incomingTitle,
}: {
  root: string
  file: GitFile
  currentTitle: string
  incomingTitle: string
}) {
  const t = useT()
  const [snapshot, setSnapshot] = useState<{ file: GitFile; data: GitConflictStages | null }>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const id = 'conflict-stages:' + crypto.randomUUID()
    let pending = true
    setSnapshot(undefined)
    void api
      .gitConflictStages(root, file.path, id)
      .then((data) => {
        if (pending) setSnapshot({ file, data })
        pending = false
      })
      .catch((error) => {
        if (pending && errorCode(error) !== 'git.readCancelled') setSnapshot({ file, data: null })
        pending = false
      })
    return () => {
      if (!pending) return
      pending = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, file, attempt])
  if (snapshot?.file !== file)
    return (
      <p role="status" className="p-2 text-xs text-muted">
        {t('diff.loading')}
      </p>
    )
  const { data } = snapshot
  if (!data || data.truncated)
    return (
      <p role="status" className="p-2 text-xs text-danger">
        {t('diff.previewSkipped')}
        {!data && (
          <button
            type="button"
            className="ml-2 text-accent hover:underline"
            onClick={() => retry((v) => v + 1)}
          >
            {t('common.retry')}
          </button>
        )}
      </p>
    )
  return <Columns data={data} currentTitle={currentTitle} incomingTitle={incomingTitle} />
}

function Columns({
  data,
  currentTitle,
  incomingTitle,
}: {
  data: GitConflictStages
  currentTitle: string
  incomingTitle: string
}) {
  const t = useT()
  const { rows, differences } = useMemo(() => compareStages(data), [data])
  const height = useSettings((s) => Math.max(24, Math.ceil(s.fontSize * 1.6)))
  const [step, setStep] = useState(0)
  const total = differences.length
  const current = total ? ((step % total) + total) % total : -1
  const target = differences[current] ?? -1
  const titles = { base: t('共同祖先'), ours: currentTitle, theirs: incomingTitle }
  const names = { base: 'Base', ours: 'Ours', theirs: 'Theirs' }
  const group = useRef<HTMLDivElement>(null)
  const jump = (direction: -1 | 1) => {
    const label = t(direction === 1 ? '下一处差异' : '上一处差异')
    return (
      <button
        type="button"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-hover"
        aria-label={label}
        data-tip={label}
        onClick={() => setStep((v) => v + direction)}
      >
        <Icon name={direction === 1 ? 'arrow-down' : 'arrow-up'} size={14} />
      </button>
    )
  }
  return (
    <section className="git-stage-comparison" aria-label={t('三方对比')}>
      <div className="git-stage-head">
        {stages.map((stage) => (
          <div key={stage} data-stage={stage}>
            <span className="truncate" data-tip={names[stage] + ' · ' + titles[stage]}>
              {names[stage]}
            </span>
            {stage === 'theirs' && total > 0 && (
              <div className="ml-auto flex items-center text-fg">
                <span className="text-muted tabular-nums">
                  {current + 1}/{total}
                </span>
                {jump(-1)}
                {jump(1)}
              </div>
            )}
          </div>
        ))}
      </div>
      <div
        className="git-stage-columns diff-selectable"
        ref={group}
        onScrollCapture={(event) => {
          const node = event.target
          if (!(node instanceof HTMLElement) || node.getAttribute('role') !== 'list') return
          group.current?.querySelectorAll<HTMLElement>('[role="list"]').forEach((other) => {
            if (other !== node && Math.abs(other.scrollTop - node.scrollTop) > 0.5)
              other.scrollTop = node.scrollTop
          })
        }}
      >
        {stages.map((stage) => (
          <div key={stage} data-stage={stage} className="flex min-h-0 min-w-0 flex-col">
            {data[stage] ? (
              <VirtualList
                fill
                label={names[stage] + ' · ' + titles[stage]}
                rowHeight={height}
                count={rows.length}
                selectedIndex={target}
                selectionKey={String(step)}
              >
                {(index) => {
                  const row = rows[index]
                  const cell = row[stage]
                  const changed =
                    stage === 'base'
                      ? row.base?.value !== row.ours?.value || row.base?.value !== row.theirs?.value
                      : cell?.value !== row.base?.value
                  return (
                    <div
                      className="git-stage-line"
                      data-line={cell?.number ?? ''}
                      data-edited={changed || undefined}
                      aria-current={target === index ? 'location' : undefined}
                      style={{ lineHeight: height + 'px' }}
                    >
                      {cell?.value.replace(/\r?\n$/, '')}
                    </div>
                  )
                }}
              </VirtualList>
            ) : (
              <p className="p-2 text-xs text-muted">
                {t(data[stage] === null ? '该版本缺少文件' : 'git.conflictEmpty')}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
