import { useMemo } from 'react'
import { GitBlameLines } from '../git/components/GitBlameView'
import { lightMemory } from '../git/lib/memoryBudget'
import { t } from '../git/i18n'
import type { FileChange } from './model'
import { Button, Empty, fullSha, useRead, useRemote } from './shared'

export function HostedBlame({
  highlight,
  sha,
  file,
  onJump,
  dialog,
  truncated,
}: {
  highlight?: boolean
  sha: string
  file: FileChange
  onJump?: (sha: string) => void
  dialog?: boolean
  truncated?: boolean
}) {
  const remote = useRemote()
  const removed = file.status === 'D'
  const path = (removed && file.oldPath) || file.path
  const result = useRead(remote, 'blame', { sha, path, light: lightMemory() }, dialog)
  const { data } = result
  const display = useMemo(
    () =>
      data && {
        lines: data.lines,
        truncated: data.truncated,
        ranges: data.ranges.map(({ email, date, ...range }) => ({
          ...range,
          authorEmail: email,
          authorTime: Date.parse(date) / 1000 || 0,
          uncommitted: false,
        })),
      },
    [data],
  )
  const base = remote.info.web + (remote.account.provider === 'gitlab' ? '/-/' : '/')
  if (!display)
    return (
      <div className="flex flex-1 flex-col items-center justify-center">
        <Empty state={result} />
        {result.error && (
          <Button
            tone="link"
            onClick={() =>
              remote.open(
                base + 'blame/' + sha + '/' + path.split('/').map(encodeURIComponent).join('/'),
              )
            }
          >
            {t('git.openRemote')}
          </Button>
        )}
      </div>
    )
  return (
    <GitBlameLines
      path={highlight ? path : undefined}
      data={display}
      patch={file.patch}
      patchTruncated={truncated}
      changedSide={removed ? 'old' : 'new'}
      onJump={
        onJump ??
        ((id) => {
          if (fullSha(id)) remote.open(base + 'commit/' + id)
        })
      }
    />
  )
}
