import { api, type GitStashEntry } from './ipc'
import { t } from '../i18n'
import { useUi } from '../store/ui'
import { branchMutation } from '../store/git'
export async function performStashAction(
  root: string,
  entry: GitStashEntry,
  action: 'apply' | 'delete',
) {
  if (
    action === 'delete' &&
    !(await useUi.getState().confirm({
      title: t('git.stash.delete'),
      message: `${entry.selector}\n${entry.message}`,
      danger: true,
    }))
  )
    return false
  return branchMutation(
    root,
    action === 'apply' ? 'apply-stash' : 'delete-stash',
    () => api.gitStashAction(root, entry.sha, action),
    action === 'apply',
  )
}
