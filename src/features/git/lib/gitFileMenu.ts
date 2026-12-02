import { api } from './ipc'
import { t } from '../i18n'
import { copyText } from './clipboard'
import { reportGitError } from './gitErrors'
import type { MenuItem } from '../components/ContextMenu'
export const absoluteGitPath = (root: string, rel: string) =>
  `${root.replace(/[\\/]$/, '')}${root.includes('\\') ? '\\' : '/'}${root.includes('\\') ? rel.replaceAll('/', '\\') : rel}`
export function gitFileMenu(
  root: string,
  rel: string,
  revision: string | null = null,
  staged = false,
): MenuItem[] {
  const open = (action: 'history' | 'quick-look') =>
    window.dispatchEvent(
      new CustomEvent('gitgt:file-tool', { detail: { root, rel, revision, staged, action } }),
    )
  return [
    { label: t('文件历史'), onClick: () => open('history') },
    ...(navigator.platform.includes('Mac')
      ? [{ label: t('快速查看'), onClick: () => open('quick-look') }]
      : []),
    { label: t('git.copyRelativePath'), onClick: () => void copyText(rel) },
    { label: t('git.copyAbsolutePath'), onClick: () => void copyText(absoluteGitPath(root, rel)) },
    {
      label: t('git.revealFile'),
      onClick: () =>
        void api.gitRevealFile(root, rel).catch((error) => reportGitError(error, root)),
    },
  ]
}
