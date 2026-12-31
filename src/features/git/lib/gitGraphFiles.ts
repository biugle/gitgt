import type { GitFile } from './ipc'
import type { FileViewMode } from '../../../shared/repository-views'
import { gitFileKind, groupGitFiles, type FileGroup } from './gitFileKinds'

export type GitFileRow = {
  path: string
  name: string
  depth: number
  file?: GitFile
  group?: FileGroup
}
const fileRowBasePadding = 12
const fileTreeIndent = 14

/** A diff may contain both the file "src" and the directory holding "src/index.ts". */
export function gitFileRowKey(path: string, file?: GitFile) {
  return file ? path : `${path}/`
}

export function gitFileRowPadding(depth: number) {
  return fileRowBasePadding + depth * fileTreeIndent
}

/** Reserve room for the deepest visible row's controls and readable filename. */
export function gitFileTreeMinWidth(rows: readonly GitFileRow[], controlsWidth: number) {
  if (!rows.length) return undefined
  const depth = rows.reduce((max, row) => Math.max(max, row.depth), 0)
  return `max(100%, calc(${gitFileRowPadding(depth) + controlsWidth}px + 12ch))`
}

// Real file and folder rows never end in '/'. Keep collapsed groups independent
// of actual folders named A, M etc. when switching between Tree and Group.
const groupKey = (code: string) => `${code}/`

export function revealFileParents(
  files: GitFile[],
  mode: FileViewMode,
  path: string,
  collapsed: Set<string>,
) {
  if (mode === 'group') {
    const file = files.find((item) => item.path === path)
    if (!file) return collapsed
    const next = new Set(collapsed)
    next.delete(groupKey(gitFileKind(file).code))
    return next
  }
  return new Set([...collapsed].filter((folder) => !path.startsWith(`${folder}/`)))
}

/** Derived only from resident file pages; no repository tree or file content is loaded. */
export function gitFileRows(
  files: GitFile[],
  mode: FileViewMode,
  collapsed: Set<string>,
  locale: string,
): GitFileRow[] {
  const compare = new Intl.Collator(locale, { numeric: true }).compare
  const byPath = (a: GitFile, b: GitFile) => compare(a.path, b.path)
  const rows: GitFileRow[] = []
  if (mode === 'group') {
    for (const group of groupGitFiles(files)) {
      // The header keeps the same ordered targets even when no children are mounted.
      group.files.sort(byPath)
      const path = groupKey(group.kind.code)
      rows.push({ path, name: group.kind.label, depth: 0, group })
      if (!collapsed.has(path)) {
        for (const file of group.files)
          rows.push({ path: file.path, name: file.path, depth: 1, file })
      }
    }
    return rows
  }
  const sorted = [...files].sort(byPath)
  if (mode === 'list')
    return sorted.map((file) => ({ path: file.path, name: file.path, depth: 0, file }))
  type Node = { path: string; name: string; file?: GitFile; children?: Map<string, Node> }
  const root: Node = { path: '', name: '' }
  for (const file of sorted) {
    let node = root
    const parts = file.path.split('/')
    for (const [index, name] of parts.entries()) {
      const key = gitFileRowKey(name, index === parts.length - 1 ? file : undefined)
      const children = (node.children ??= new Map<string, Node>())
      let child = children.get(key)
      if (!child) {
        child = { path: node.path ? `${node.path}/${name}` : name, name }
        children.set(key, child)
      }
      node = child
    }
    node.file = file
  }
  const visit = (node: Node, depth: number) => {
    if (!node.children) return
    for (const child of [...node.children.values()].sort(
      (a, b) => Number(Boolean(a.file)) - Number(Boolean(b.file)) || compare(a.name, b.name),
    )) {
      rows.push({ path: child.path, name: child.name, depth, file: child.file })
      if (!child.file && !collapsed.has(child.path)) visit(child, depth + 1)
    }
  }
  visit(root, 0)
  return rows
}

/** Calendar comparisons use local dates, including midnight and daylight-saving transitions. */
export function gitCommitDay(time: number, now = new Date()): 'today' | 'yesterday' | null {
  const date = new Date(time * 1000)
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  if (same(date, now)) return 'today'
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  return same(date, yesterday) ? 'yesterday' : null
}
