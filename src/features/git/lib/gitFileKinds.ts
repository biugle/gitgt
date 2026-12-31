import type { GitFile } from './ipc'

// Git reports the two sides of a partially staged file independently. Always group
// the rows from just one list, keeping the original status for native validation.
const other = { code: 'X', label: '文件分组其他' } as const
const kinds = [
  {
    code: 'A',
    label: '文件分组新增',
    stage: '暂存所有新增',
    unstage: '取消暂存所有新增',
    discard: '丢弃所有新增',
  },
  {
    code: 'M',
    label: '文件分组修改',
    stage: '暂存所有修改',
    unstage: '取消暂存所有修改',
    discard: '丢弃所有修改',
  },
  {
    code: 'D',
    label: '文件分组删除',
    stage: '暂存所有删除',
    unstage: '取消暂存所有删除',
    discard: '丢弃所有删除',
  },
  {
    code: 'R',
    label: '文件分组重命名',
    stage: '暂存所有重命名',
    unstage: '取消暂存所有重命名',
    discard: '丢弃所有重命名',
  },
  {
    code: 'C',
    label: '文件分组副本',
    stage: '暂存所有复制',
    unstage: '取消暂存所有复制',
    discard: '丢弃所有复制',
  },
  {
    code: 'T',
    label: '文件分组类型变更',
    stage: '暂存所有类型变更',
    unstage: '取消暂存所有类型变更',
    discard: '丢弃所有类型变更',
  },
  { code: 'U', label: '文件分组冲突' },
  other,
] as const

type FileKind = (typeof kinds)[number]
export type FileGroup = { kind: FileKind; files: GitFile[] }
const byStatus = new Map<string, FileKind>(kinds.map((kind) => [kind.code, kind]))

const unmerged = new Set(['U', 'UU', 'AU', 'UA', 'DU', 'UD', 'AA', 'DD'])
export const isConflictFileStatus = (status?: string) => unmerged.has(status ?? '')

export function gitFileKind(file: GitFile) {
  const status = file.status
  const code = status === '?' ? 'A' : isConflictFileStatus(status) ? 'U' : status
  return byStatus.get(code) ?? other
}

/** Group existing file references in menu order, retaining the caller's order within each group. */
export function groupGitFiles(files: GitFile[]): FileGroup[] {
  const groups = new Map<FileKind, GitFile[]>()
  for (const file of files) {
    const kind = gitFileKind(file)
    const group = groups.get(kind)
    if (group) group.push(file)
    else groups.set(kind, [file])
  }
  return kinds.flatMap((kind) => {
    const files = groups.get(kind)
    return files ? [{ kind, files }] : []
  })
}
