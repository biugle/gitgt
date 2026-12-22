import { useEffect, useState } from 'react'
import { api, errorCode, type GitConflictPreview, type GitFile } from './ipc'
import { reportGitError } from './gitErrors'

/** Read selected conflict content in every diff layout, including unchanged porcelain U states. */
export function useGitConflictPreview(root: string, file: GitFile | undefined, epoch: number) {
  const path = file?.path
  const key = `${root}\0${path ?? ''}`
  const [snapshot, setSnapshot] = useState<{
    key: string
    epoch: number
    file: GitFile
    data: GitConflictPreview
  } | null>(null)
  const [settled, setSettled] = useState('')
  const requestKey = `${key}\0${epoch}`
  useEffect(() => {
    setSnapshot((current) => (current?.key === key && file ? current : null))
    if (!file) return
    let alive = true
    const id = `conflict-preview:${crypto.randomUUID()}`
    setSettled('')
    void api
      .gitConflictPreview(root, file.path, id)
      .then((data) => {
        if (alive) setSnapshot({ key, epoch, file, data })
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
      .finally(() => {
        if (alive) setSettled(requestKey)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, file, epoch])
  const current = Boolean(
    snapshot?.key === key && snapshot.epoch === epoch && snapshot.file === file,
  )
  return {
    data: snapshot?.key === key ? snapshot.data : null,
    refreshing: settled !== requestKey || !current,
    ready: Boolean(current && snapshot && !snapshot.data.truncated && !snapshot.data.blocks.length),
  }
}
