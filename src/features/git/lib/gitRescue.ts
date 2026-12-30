import { nativeCall } from '../../../lib/api'

export type RescueSource = { kind: 'head' } | { kind: 'branch' | 'saved'; name: string }
export type RescueEntry = {
  sha: string
  subject: string
  time: number | null
  after: string | null
  action:
    | 'reset'
    | 'beforeReset'
    | 'amend'
    | 'beforeAmend'
    | 'checkout'
    | 'beforeCheckout'
    | 'rebase'
    | 'beforeRebase'
    | 'merge'
    | 'commit'
    | 'saved'
    | 'other'
}
export const rescuePageSize = 50
export const rescueApi = {
  page: (root: string, requestId: string, source: RescueSource, offset: number) =>
    nativeCall<{ entries: RescueEntry[]; hasMore: boolean }>('git_rescue_page', {
      root,
      requestId,
      source,
      offset,
      limit: rescuePageSize,
    }),
}
