import { useLayoutEffect, useRef, useState } from 'react'
import { sanitizeGitText } from '../../../lib/redact'
import { notify } from '../../../shared/notice'
import { useT } from '../i18n'
import { logGitError } from '../lib/gitErrors'
import { api, errorCode, errorText } from '../lib/ipc'
import type { MenuItem } from './ContextMenu'

type ExportJob = { id: string; cancelling: boolean; clear?: () => void }

export function useCommitArchive(root: string, inactive: boolean) {
  const t = useT()
  const active = useRef<ExportJob | null>(null)
  const [pending, setPending] = useState(false)
  useLayoutEffect(() => {
    setPending(false)
    return () => {
      const job = active.current
      active.current = null
      job?.clear?.()
      if (job && !job.cancelling) void api.gitCancelRead(job.id).catch(() => {})
    }
  }, [root, inactive])

  const failure = (error: unknown, operation: string) => {
    logGitError(error, root, operation)
    notify(
      operation + ' · ' + sanitizeGitText(errorText(error) || t('common.unknownError')),
      'error',
    )
  }

  const exportZip = async (sha: string) => {
    if (inactive || active.current) return
    const job: ExportJob = { id: 'archive:' + crypto.randomUUID(), cancelling: false }
    active.current = job
    setPending(true)
    const title = t('导出源码 ZIP')
    const cancel = async () => {
      if (active.current !== job || job.cancelling) return
      job.cancelling = true
      showProgress()
      try {
        await api.gitCancelRead(job.id)
      } catch (error) {
        if (active.current !== job) return
        job.cancelling = false
        showProgress()
        failure(error, t('取消导出'))
      }
    }
    const showProgress = () => {
      const label = t(job.cancelling ? '正在取消导出' : '正在导出源码 ZIP')
      job.clear = notify(label + ' · ' + sha.slice(0, 8), 'loading', {
        action: { label: t('取消导出'), run: cancel, disabled: job.cancelling },
      })
    }
    showProgress()
    try {
      const saved = await api.gitExportArchive(root, job.id, sha, title)
      if (active.current !== job) return
      if (saved) notify(t('已导出源码 ZIP'), 'success')
      else notify(t('已取消导出源码 ZIP'), 'warning')
    } catch (error) {
      if (active.current !== job) return
      if (errorCode(error) === 'git.readCancelled') notify(t('已取消导出源码 ZIP'), 'warning')
      else failure(error, title)
    } finally {
      if (active.current === job) {
        active.current = null
        job.clear?.()
        setPending(false)
      }
    }
  }
  const items = (sha: string): MenuItem[] =>
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sha)
      ? [
          {
            label: t('导出源码 ZIP'),
            disabled: pending || inactive,
            onClick: () => void exportZip(sha),
          },
        ]
      : []
  return { items }
}
