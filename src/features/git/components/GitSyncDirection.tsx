import { VirtualList } from './VirtualList'
import { t } from '../i18n'
import type { GitPushSelection } from '../lib/ipc'

function direction(source: string, target: string, extra: string[] = [], details: string[] = []) {
  const suffix = extra.join(' · ')
  const summary = [`${source} → ${target}`, suffix].filter(Boolean).join(' · ')
  return { source, target, suffix, tip: [summary, ...details].join('\n') }
}

const local = (name: string) => `${t('git.repo.typeLocal')} ${name}`

export function pullDirection(remote: string, branch: string, target: string) {
  return direction(`${remote}/${branch}`, local(target))
}

export function pushDirection(
  remote: string,
  branches: GitPushSelection['branches'],
  tags: boolean,
  addresses: number,
) {
  const extra = []
  if (tags && branches.length) extra.push(t('同步全部标签'))
  if (addresses > 1) extra.push(t('同步地址数量', { count: addresses }))
  if (!branches.length) return direction(t('同步全部标签'), remote, extra)
  if (branches.length === 1)
    return direction(local(branches[0].local), `${remote}/${branches[0].remote}`, extra)

  // Search can hide selected rows. Count the entire request but bound tooltip work.
  const details = branches
    .slice(0, 5)
    .map((item) => `${local(item.local)} → ${remote}/${item.remote}`)
  if (branches.length > details.length) details.push(`+ ${branches.length - details.length}`)
  return direction(t('同步本地分支数量', { count: branches.length }), remote, extra, details)
}

export function GitSyncDirection({ preview }: { preview: ReturnType<typeof direction> }) {
  return (
    <div
      className="mr-auto flex min-w-0 items-center gap-1.5 text-xs text-muted"
      data-tip={preview.tip}
      dir="ltr"
    >
      <bdi className="min-w-0 truncate" title={preview.source}>
        {preview.source}
      </bdi>
      <span className="shrink-0 text-accent">→</span>
      <bdi className="min-w-0 truncate font-medium text-fg" title={preview.target}>
        {preview.target}
      </bdi>
      {preview.suffix && (
        <span className="min-w-0 truncate" title={preview.suffix}>
          · {preview.suffix}
        </span>
      )}
    </div>
  )
}

export function PushAddresses({ urls }: { urls: string[] }) {
  return (
    <>
      {urls.length > 1 && (
        <div className="font-medium text-warning">
          {t('推送到全部地址', { count: urls.length })}
        </div>
      )}
      {urls.length === 1 ? (
        <div className="truncate cursor-text select-text" title={urls[0]}>
          {urls[0]}
        </div>
      ) : (
        <VirtualList count={urls.length} rowHeight={18} maxHeight={96}>
          {(i) => (
            <div className="truncate cursor-text select-text" title={urls[i]}>
              {urls[i]}
            </div>
          )}
        </VirtualList>
      )}
    </>
  )
}
