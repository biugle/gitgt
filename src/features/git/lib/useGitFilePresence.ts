import { useEffect, useState } from 'react'
import { api, errorCode } from './ipc'
import { reportGitError } from './gitErrors'
/** One cancellable filesystem check per opened file menu, with no Git process or polling. */
export function useGitFilePresence(root: string, rel: string | null) {
  const key = JSON.stringify([root, rel])
  const [result, setResult] = useState({ key: '', exists: false })
  useEffect(() => {
    if (!rel) return
    let alive = true
    const id = `file-exists:${crypto.randomUUID()}`
    void api
      .gitFileExists(root, rel, id)
      .then((exists) => {
        if (alive) setResult({ key, exists })
      })
      .catch((error) => {
        if (alive && errorCode(error) !== 'git.readCancelled') reportGitError(error, root)
      })
    return () => {
      alive = false
      void api.gitCancelRead(id).catch(() => {})
    }
  }, [root, rel])
  return result.key === key && result.exists
}
