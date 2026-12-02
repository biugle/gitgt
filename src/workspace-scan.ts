import { nativeCall } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import { WORKSPACE_LIMITS, type Workspace } from './lib/workspace'
import { checkbox } from './views/controls'
import type { RepositoryKey } from './repository-copy'
type Info = { root: string; name: string; isWorktree: boolean; parentRoot?: string }
type Host = {
  t: (key: RepositoryKey) => string
  state: () => Workspace
  save: (value: Workspace) => Promise<void>
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
  ) => HTMLFormElement
  alive: () => boolean
  button: string
}
export async function scanRepositories(host: Host) {
  const path = await nativeCall<string | null>('git_choose_directory')
  if (!path || !host.alive()) return
  const repos = await nativeCall<Info[]>('git_scan_repositories', { path })
  if (!host.alive()) return
  host.show(
    host.t('扫描目录'),
    `<div class="scan-results">${repos.length ? repos.map((repo, index) => `<label>${checkbox('repository', String(index), true, repo.name)}<span><strong>${h(repo.name)}</strong><small title="${h(repo.root)}">${h(repo.root)}</small></span></label>`).join('') : h(host.t('没有匹配仓库'))}</div>`,
    async (form) => {
      const selected = [...form.querySelectorAll<HTMLInputElement>('input:checked')].map(
        (input) => repos[Number(input.value)],
      )
      let state = host.state()
      for (const info of selected) {
        const repo = {
          ...info,
          id:
            state.tabs.find((tab) => tab.root === info.root)?.id ||
            state.recent.find((tab) => tab.root === info.root)?.id ||
            crypto.randomUUID(),
          groupId: state.activeGroupId,
        }
        state = {
          ...state,
          recent: [
            { ...repo, openedAt: Date.now() },
            ...state.recent.filter((item) => item.root !== repo.root),
          ].slice(0, WORKSPACE_LIMITS.recent),
        }
      }
      await host.save(state)
    },
    host.button,
  )
}
