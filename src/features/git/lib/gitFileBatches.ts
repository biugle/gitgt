import type { GitFile } from './ipc'
import type { TFunction } from '../i18n'
import type { ConfirmDetail } from '../store/ui'

// Git reports the two sides of a partially staged file independently. Always group
// the rows from just one list, keeping the original status for native validation.
const actions = [
  { code: 'A', stage: '暂存所有新增', unstage: '取消暂存所有新增', discard: '丢弃所有新增' },
  { code: 'M', stage: '暂存所有修改', unstage: '取消暂存所有修改', discard: '丢弃所有修改' },
  { code: 'D', stage: '暂存所有删除', unstage: '取消暂存所有删除', discard: '丢弃所有删除' },
  { code: 'R', stage: '暂存所有重命名', unstage: '取消暂存所有重命名', discard: '丢弃所有重命名' },
  { code: 'C', stage: '暂存所有复制', unstage: '取消暂存所有复制', discard: '丢弃所有复制' },
  {
    code: 'T',
    stage: '暂存所有类型变更',
    unstage: '取消暂存所有类型变更',
    discard: '丢弃所有类型变更',
  },
]
const kinds = new Set(actions.map(({ code }) => code))
const kind = (file: GitFile) => (file.status === '?' ? 'A' : file.status)
const added = (file: GitFile) => kind(file) === 'A' || file.status === 'C'
export const canBatchFile = (file: GitFile) => kinds.has(kind(file))

export function gitFileBatches(files: GitFile[]) {
  const all = files.filter(canBatchFile)
  const groups = new Map<string, GitFile[]>()
  for (const file of all) {
    const code = kind(file)
    const group = groups.get(code)
    if (group) group.push(file)
    else groups.set(code, [file])
  }
  const batches = actions.flatMap((action) => {
    const files = groups.get(action.code)
    return files ? [{ ...action, files }] : []
  })
  const existing = all.filter((file) => !added(file))
  if (existing.length && existing.length < all.length) {
    batches.push({
      code: 'existing',
      stage: '暂存除新增外的改动',
      unstage: '取消暂存除新增外的改动',
      discard: '丢弃除新增外的改动',
      files: existing,
    })
  }
  return { batches, all }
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
