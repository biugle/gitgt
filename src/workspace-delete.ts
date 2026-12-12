import { api } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import { checkbox } from './views/controls'
import type { Repository, Workspace } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
export function deleteRepository(
  repo: Repository,
  host: {
    t: (key: RepositoryKey) => string
    show: (
      title: string,
      body: string,
      submit: (form: HTMLFormElement) => Promise<unknown>,
      button: string,
      danger?: boolean,
    ) => HTMLFormElement
    receive: (workspace: Workspace) => void
  },
) {
  host.show(
    host.t('删除项目'),
    `<p>${h(host.t('删除项目说明'))}</p><p class="worktree-path">${h(repo.root)}</p><label class="checkbox-label">${checkbox('deleteFiles', 'on', false, host.t('删除本地文件夹'))}${h(host.t('删除本地文件夹'))}</label><p class="danger">${h(host.t('删除文件夹说明'))}</p>`,
    async (form) => {
      const workspace = await api.removeRepository(repo.root, new FormData(form).has('deleteFiles'))
      host.receive(workspace)
    },
    host.t('删除'),
    true,
  )
}
