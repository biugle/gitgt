import type { GitFile } from './ipc'
import type { TFunction } from '../i18n'
import type { ConfirmDetail } from '../store/ui'
import { gitFileKind, groupGitFiles, type FileGroup } from './gitFileKinds'

export const discardDeletesFile = (code: FileGroup['kind']['code']) => code === 'A' || code === 'C'
const added = (file: GitFile) => discardDeletesFile(gitFileKind(file).code)
export const canBatchFile = (file: GitFile) => 'stage' in gitFileKind(file)

export function gitFileBatches(files: GitFile[]) {
  const all = files.filter(canBatchFile)
  const batches = groupGitFiles(all).flatMap(({ kind, files }) =>
    'stage' in kind ? [{ ...kind, files }] : [],
  )
  const existing = all.filter((file) => !added(file))
  return {
    batches,
    all,
    existing: existing.length && existing.length < all.length ? existing : null,
  }
}

export function discardConfirmation(files: GitFile[], title: string, t: TFunction) {
  let removed = 0
  const details = files.map((file): ConfirmDetail => {
    if (added(file)) {
      removed++
      return { label: file.path, tone: 'removed' }
    }
    const label = file.originalPath ? `${file.path} → ${file.originalPath}` : file.path
    return { label, tone: file.status === 'D' ? 'added' : 'default' }
  })
  let key = '确认丢弃未暂存改动'
  if (removed === files.length) key = '确认删除新增文件'
  else if (removed) key = '确认丢弃全部改动'
  else if (files.every((file) => file.status === 'D')) key = '确认恢复删除文件'
  else if (files.every((file) => file.status === 'R')) key = '确认撤销重命名'
  return { title, message: t(key, { count: files.length, removed }), details, danger: true }
}
