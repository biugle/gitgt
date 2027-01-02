import { api } from './ipc'
import { t } from '../i18n'
import { copyText } from './clipboard'
import { reportGitError } from './gitErrors'
import type { MenuItem } from '../components/ContextMenu'
export const absoluteGitPath = (root: string, rel: string) =>
  `${root.replace(/[\\/]$/, '')}${root.includes('\\') ? '\\' : '/'}${root.includes('\\') ? rel.replaceAll('/', '\\') : rel}`
export function openFileHistory(
  root: string,
  rel: string,
  revision: string | null,
  staged = false,
) {
  window.dispatchEvent(
    new CustomEvent('gitgt:file-tool', {
      detail: { root, rel, revision, staged, action: 'history' },
    }),
  )
}

export function gitFileMenu(
  root: string,
  rel: string,
  revision: string | null = null,
  staged = false,
  exists = true,
  editor?: MenuItem,
  lineHistory?: MenuItem,
  historyRel = rel,
): MenuItem[] {
  const open = (action: 'quick-look' | 'open-with') =>
    window.dispatchEvent(
      new CustomEvent('gitgt:file-tool', { detail: { root, rel, revision, staged, action } }),
    )
  return [
    ...(lineHistory ? [lineHistory] : []),
    { label: t('文件历史'), onClick: () => openFileHistory(root, historyRel, revision, staged) },
    ...(editor ? [editor] : []),
    { label: t('git.openWith'), disabled: !exists, onClick: () => open('open-with') },
    ...(navigator.platform.includes('Mac')
      ? [{ label: t('快速查看'), disabled: !exists, onClick: () => open('quick-look') }]
      : []),
    { label: t('git.copyRelativePath'), onClick: () => void copyText(rel) },
    { label: t('git.copyAbsolutePath'), onClick: () => void copyText(absoluteGitPath(root, rel)) },
    {
      label: t('git.revealFile'),
      disabled: !exists,
      onClick: () =>
        void api.gitRevealFile(root, rel).catch((error) => reportGitError(error, root)),
    },
  ]
}
