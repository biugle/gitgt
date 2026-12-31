import {
  FILE_VIEW_MODES,
  isFileViewMode,
  type FileViewMode,
} from '../../../shared/repository-views'
import { useT } from '../i18n'
import { Icon, type IconName } from './Icon'
import { Picker } from './Picker'

const icons: Record<FileViewMode, IconName> = {
  list: 'list-view',
  tree: 'folder-tree',
  group: 'group-view',
}

export function GitFileViewPicker({
  value,
  onPick,
  section,
}: {
  value: FileViewMode
  onPick: (mode: FileViewMode) => void
  section?: string
}) {
  const t = useT()
  const labels = {
    list: t('git.graph.fileList'),
    tree: t('git.graph.fileTree'),
    group: t('文件分组视图'),
  }
  return (
    <Picker
      label={section ? `${t('git.graph.fileView')} · ${section}` : t('git.graph.fileView')}
      hideLabel
      icon={section && <Icon name={icons[value]} size={14} />}
      valueClassName="git-file-view-label text-fg"
      value={value}
      onPick={(mode) => {
        if (isFileViewMode(mode)) onPick(mode)
      }}
      options={FILE_VIEW_MODES.map((id) => ({ id, label: labels[id] }))}
    />
  )
}
