import { useEffect, useState } from 'react'
import { api, errorText } from './ipc'
import { t } from '../i18n'

/** Callers memoize the request with its inputs. Never show an older request's data. */
export function useGitRead<T>(
  request: ((id: string) => Promise<T>) | null,
  delay = 0,
  kind: 'preview' | 'merge-preview' = 'preview',
) {
  const [result, setResult] = useState<{ request: typeof request; data?: T; error?: string }>()
  useEffect(() => {
    if (!request) {
      setResult(undefined)
      return
    }
    const id = `${kind}:${crypto.randomUUID()}`
    let pending = false
    const run = () => {
      pending = true
      void request(id).then(
        (data) => {
          if (pending) setResult({ request, data })
          pending = false
        },
        (reason) => {
          if (pending) setResult({ request, error: errorText(reason) || t('common.unknownError') })
          pending = false
        },
      )
    }
    const timer = delay ? setTimeout(run, delay) : undefined
    if (!delay) run()
    return () => {
      clearTimeout(timer)
      if (pending) void api.gitCancelRead(id).catch(() => {})
      pending = false
    }
  }, [request, delay, kind])
  return result?.request === request ? result : undefined
}
