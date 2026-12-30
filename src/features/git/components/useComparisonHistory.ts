import { useCallback, useEffect, useState } from 'react'
import {
  comparisonApi,
  type GitComparisonHistory,
  type GitComparisonPage,
} from '../lib/gitComparison'
import { useGitRead } from '../lib/useGitRead'

type Summary = { root: string; from: string; to: string; data: GitComparisonHistory }

/** Only the last completed pair lives in the dialog. Never block a patch on a history walk. */
export function useComparisonHistory(root: string, page?: GitComparisonPage) {
  const from = page?.resolved.from.kind === 'commit' ? page.resolved.from.name : ''
  const to = page?.resolved.to.kind === 'commit' ? page.resolved.to.name : ''
  const [last, setLast] = useState<Summary>()
  const [attempt, setAttempt] = useState(0)
  const refresh = () => {
    setLast(undefined)
    setAttempt((value) => value + 1)
  }
  let data: GitComparisonHistory | undefined
  if (from && to) {
    if (from === to) data = { fromOnly: 0, toOnly: 0, commonBase: from, baseIssue: null }
    else if (last?.root === root && (!page?.mergeBase || last.data.commonBase === page.mergeBase)) {
      if (last.from === from && last.to === to) data = last.data
      else if (last.from === to && last.to === from)
        data = { ...last.data, fromOnly: last.data.toOnly, toOnly: last.data.fromOnly }
    }
  }
  const read = useCallback(
    (id: string) =>
      comparisonApi.history(root, id, {
        from: { kind: 'commit', name: from },
        to: { kind: 'commit', name: to },
      }),
    [root, from, to, attempt],
  )
  const result = useGitRead(from && to && !data ? read : null)
  useEffect(() => {
    if (result?.data) setLast({ root, from, to, data: result.data })
  }, [result, root, from, to])
  return { data: data ?? result?.data, error: result?.error, refresh }
}
