import './workspace-recents.css'
import { escapeHtml as h } from './lib/settings'
import { icon } from './lib/icons'
import type { Repository } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
type Host = {
  list: Repository[]
  t: (key: RepositoryKey) => string
  groupName: (id: string) => string
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
  ) => HTMLFormElement
  close: () => void
  open: (repo: Repository) => Promise<void>
  context?: (repo: Repository, x: number, y: number) => void
}
export function showRepositories(host: Host) {
  const { list, t, groupName, show, close, open } = host
  const form = show(
    t('所有本地项目'),
    `<input class="text-input" data-project-search type="search" placeholder="${h(t('搜索仓库'))}" aria-label="${h(t('搜索仓库'))}" autofocus><div class="all-repositories"></div>`,
    async () => {},
    t('确定'),
  )
  form.querySelector<HTMLButtonElement>('button[type="submit"]')!.hidden = true
  const input = form.querySelector<HTMLInputElement>('[data-project-search]')!
  const results = form.querySelector<HTMLElement>('.all-repositories')!
  const update = () => {
    const q = input.value.trim().toLocaleLowerCase()
    const matches = list.filter((r) =>
      `${r.name} ${r.root} ${groupName(r.groupId)}`.toLocaleLowerCase().includes(q),
    )
    results.innerHTML = matches.length
      ? matches
          .map(
            (r, i) =>
              `<button type="button" data-project="${i}" title="${h(r.root)}">${icon(r.isWorktree ? 'worktree' : 'folder', 18)}<span><strong title="${h(r.name)}">${h(r.name)}</strong><span title="${h(r.root)}">${h(r.root)}</span></span><small title="${h(groupName(r.groupId))}">${h(groupName(r.groupId))}</small></button>`,
          )
          .join('')
      : `<p>${h(t('没有匹配仓库'))}</p>`
    results.querySelectorAll<HTMLButtonElement>('[data-project]').forEach((button) => {
      button.addEventListener('click', () => {
        close()
        void open(matches[Number(button.dataset.project)])
      })
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault()
        host.context?.(matches[Number(button.dataset.project)], event.clientX, event.clientY)
      })
    })
  }
  input.addEventListener('input', update)
  update()
}
