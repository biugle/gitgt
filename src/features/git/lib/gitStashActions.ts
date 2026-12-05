import { api, type GitStashEntry } from './ipc'
import { t } from '../i18n'
import { useUi } from '../store/ui'
import { branchMutation } from '../store/git'
import { reportGitError } from './gitErrors'
export async function applyPreviousStash(root: string) {
  try {
    const entry = (await api.gitStashList(root, 0)).entries[0]
    if (!entry) {
      useUi.getState().toast(t('git.noStashes'), 'warning')
      return false
    }
    return performStashAction(root, entry, 'apply')
  } catch (error) {
    reportGitError(error, root)
    return false
  }
}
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
