import type { GitFile, LineHistoryQuery } from './ipc'
import { t } from '../i18n'
import { useUi } from '../store/ui'
import { openFileHistory } from './gitFileMenu'

export type HistorySide = 'old' | 'new'
export type FileSnapshot = {
  rel: string
  historyRel?: string
} & ({ kind: 'working' | 'index'; sha?: undefined } | { kind: 'commit'; sha: string })
type Open = (query: LineHistoryQuery) => void

export function workspaceSnapshot(
  file: GitFile,
  staged: boolean,
  conflict: boolean,
  head: string | undefined,
  side: HistorySide,
  renamedFrom?: string | null,
): FileSnapshot | undefined {
  const old = side === 'old'
  const rel = (old && file.originalPath) || file.path
  if (old && (staged || conflict)) return head ? { rel, kind: 'commit', sha: head } : undefined
  return {
    rel,
    kind: old || (staged && !conflict) ? 'index' : 'working',
    historyRel: renamedFrom || file.originalPath || rel,
  }
}

export function revisionSnapshot(
  file: GitFile,
  sha: string | null,
  parent: string | null,
  head: string,
  side: HistorySide,
): FileSnapshot | undefined {
  const rel = (side === 'old' && file.originalPath) || file.path
  if (side === 'new' && !sha) return { rel, kind: 'working', historyRel: file.originalPath || rel }
  const revision = side === 'new' ? sha : sha ? parent : head
  return revision ? { rel, kind: 'commit', sha: revision } : undefined
}

function queryLine(
  root: string,
  target: FileSnapshot,
  line: number,
  open: Open,
  expected?: string,
) {
  const source =
    target.kind === 'commit'
      ? { kind: 'commit' as const, sha: target.sha }
      : target.kind === 'working' && target.historyRel && target.historyRel !== target.rel
        ? { kind: 'working' as const, expected, original: target.historyRel }
        : { kind: target.kind, expected }
  open({ root, rel: target.rel, line, source })
}

export function previewHistory(
  root: string,
  snapshot: (side: HistorySide) => FileSnapshot | undefined,
  open: Open,
) {
  return {
    onLineHistory(side: HistorySide, line: number, text: string) {
      const target = snapshot(side)
      if (target) queryLine(root, target, line, open, text)
    },
    onFileHistory(side: HistorySide) {
      const target = snapshot(side)
      if (target) openFileHistory(root, target.historyRel || target.rel, target.sha ?? null)
    },
  }
}

export async function chooseHistoryLine(root: string, target: FileSnapshot, open: Open) {
  const ui = useUi.getState()
  const answer = await ui.prompt({ title: t('行历史'), message: t('行号'), value: '1' })
  if (answer === null) return
  const line = Number(answer)
  if (
    !/^\d+$/.test(answer.trim()) ||
    !Number.isSafeInteger(line) ||
    line < 1 ||
    line > 0xffffffff
  ) {
    ui.toast(t('请输入有效行号'), 'error')
    return
  }
  queryLine(root, target, line, open)
}
