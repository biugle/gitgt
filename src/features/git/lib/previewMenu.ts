import type { MenuItem } from '../components/ContextMenu'
import type { HistorySide } from './previewHistory'
import { t } from '../i18n'
export type PreviewMenuActions = {
  onLineHistory?: (side: HistorySide, line: number, text: string) => void
  onFileHistory?: (side: HistorySide) => void
  aiExplain?: { label: string; run: (text: string) => void }
}
export function previewMenuItems(
  actions: PreviewMenuActions,
  side: HistorySide,
  line: number | null,
  content: string,
  selection: string,
): MenuItem[] {
  const items: MenuItem[] = []
  if (actions.aiExplain) {
    const explain = actions.aiExplain
    items.push({
      label: explain.label,
      tone: 'ai',
      icon: 'sparkle',
      disabled: !selection,
      onClick: () => explain.run(selection),
    })
  }
  if (actions.onLineHistory && line !== null) {
    const open = actions.onLineHistory
    items.push({ label: t('行历史'), onClick: () => open(side, line, content) })
  }
  if (actions.onFileHistory) {
    const open = actions.onFileHistory
    items.push({ label: t('文件历史'), onClick: () => open(side) })
  }
  return items
}
