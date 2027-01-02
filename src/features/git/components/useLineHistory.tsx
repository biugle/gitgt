import { lazy, Suspense, useState } from 'react'
import type { LineHistoryQuery } from '../lib/ipc'

const LineHistoryDialog = lazy(() => import('./LineHistoryDialog'))

export function useLineHistory() {
  const [query, open] = useState<LineHistoryQuery>()
  return {
    open,
    active: !!query,
    dialog: query && (
      <Suspense fallback={null}>
        <LineHistoryDialog query={query} onClose={() => open(undefined)} />
      </Suspense>
    ),
  }
}
