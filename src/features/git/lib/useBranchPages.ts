import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorCode, type GitBranchPage } from './ipc'
import { reportGitError } from './gitErrors'

type RetainedPage = { index: number; data: GitBranchPage }
/** Three pages plus small cursor bookmarks preserve scrolling in both directions. */
export function useBranchPages(root: string, search = '', remoteOnly = false, enabled = true) {
  const [data, setData] = useState<GitBranchPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [removed, setRemoved] = useState(0),
    [prepended, setPrepended] = useState(0)
  const [revision, setRevision] = useState(0)
  const request = useRef(''),
    generation = useRef(0)
  const retained = useRef<RetainedPage[]>([]),
    cursors = useRef([''])
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  const load = useCallback(
    async (direction: 'first' | 'next' | 'previous') => {
      if (request.current) return
      const pages = retained.current
      const last = pages.at(-1),
        first = pages[0]
      if (direction === 'next' && !last?.data.hasMore) return
      if (direction === 'previous' && (!first || first.index === 0)) return
      const index =
        direction === 'first' ? 0 : direction === 'next' ? last!.index + 1 : first!.index - 1
      const cursor = direction === 'next' ? last!.data.nextCursor : cursors.current[index]
      if (cursor === undefined) return
      const token = `branch-page:${crypto.randomUUID()}`,
        version = generation.current
      request.current = token
      setLoading(true)
      try {
        const page = await api.gitBranchPage(
          root,
          token,
          cursor,
          search,
          remoteOnly,
          direction === 'first' ? '' : first!.data.head,
        )
        if (request.current !== token || generation.current !== version) return
        cursors.current[index] = cursor
        const item = { index, data: page }
        const next =
          direction === 'first'
            ? [item]
            : direction === 'next'
              ? [...pages, item]
              : [item, ...pages]
        if (next.length > 3) {
          if (direction === 'next') {
            const removedCount = next.shift()!.data.branches.length
            setRemoved((value) => value + removedCount)
          } else next.pop()
        }
        if (direction === 'previous') setPrepended((value) => value + page.branches.length)
        retained.current = next
        const tail = next.at(-1)!.data
        setData({ ...tail, branches: next.flatMap((entry) => entry.data.branches) })
      } catch (error) {
        if (request.current === token && errorCode(error) !== 'git.readCancelled')
          reportGitError(error, root)
      } finally {
        if (request.current === token) {
          request.current = ''
          setLoading(false)
        }
      }
    },
    [root, search, remoteOnly],
  )
  useEffect(() => {
    if (!enabled) return
    generation.current++
    retained.current = []
    cursors.current = ['']
    setData(null)
    setLoading(true)
    setRemoved(0)
    setPrepended(0)
    const timer = search ? setTimeout(() => void load('first'), 180) : undefined
    if (!search) void load('first')
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      generation.current++
      const token = request.current
      request.current = ''
      if (token) void api.gitCancelRead(token).catch(() => {})
    }
  }, [load, revision, enabled])
  return {
    data,
    loading,
    removed,
    prepended,
    hasPrevious: (retained.current[0]?.index ?? 0) > 0,
    refresh,
    loadMore: () => load('next'),
    loadPrevious: () => load('previous'),
  }
}
