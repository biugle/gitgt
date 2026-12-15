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
  closeLabel: string
  open: (repo: Repository) => Promise<void>
  context?: (repo: Repository, x: number, y: number) => void
}
export function showRepositories(host: Host) {
  const { list, t, groupName, show, close, closeLabel, open } = host
  const form = show(
    t('打开仓库'),
    `<input class="text-input" data-project-search type="search" role="combobox" aria-autocomplete="list" aria-controls="all-repositories-list" aria-expanded="true" placeholder="${h(t('搜索仓库'))}" aria-label="${h(t('搜索仓库'))}" autofocus><div class="all-repositories" id="all-repositories-list" role="listbox" aria-label="${h(t('打开仓库'))}"></div>`,
    async () => {},
    t('确定'),
  )
  form.querySelector<HTMLButtonElement>('button[type="submit"]')!.hidden = true
  const heading = form.querySelector('h2')
  if (heading) {
    const header = document.createElement('div')
    header.className = 'all-repositories-heading'
    const closeButton = document.createElement('button')
    closeButton.type = 'button'
    closeButton.className = 'icon-button'
    closeButton.dataset.closeRepositories = ''
    closeButton.setAttribute('aria-label', closeLabel)
    closeButton.title = closeLabel
    closeButton.innerHTML = icon('close', 14)
    closeButton.addEventListener('click', close)
    heading.before(header)
    header.append(heading, closeButton)
  }
  const input = form.querySelector<HTMLInputElement>('[data-project-search]')!
  const results = form.querySelector<HTMLElement>('.all-repositories')!
  let matches: Repository[] = []
  let activeIndex = -1
  const activate = (index: number) => {
    if (!matches.length) {
      activeIndex = -1
      input.removeAttribute('aria-activedescendant')
      return
    }
    activeIndex = Math.max(0, Math.min(matches.length - 1, index))
    const active = results.querySelector<HTMLButtonElement>(`[data-project="${activeIndex}"]`)
    results.querySelectorAll<HTMLButtonElement>('[data-project]').forEach((button, at) => {
      const selected = at === activeIndex
      button.dataset.active = String(selected)
      button.setAttribute('aria-selected', String(selected))
    })
    if (active) {
      input.setAttribute('aria-activedescendant', active.id)
      active.scrollIntoView?.({ block: 'nearest' })
    }
  }
  const openActive = () => {
    const repo = matches[activeIndex]
    if (!repo) return
    close()
    void open(repo)
  }
  const update = () => {
    const q = input.value.trim().toLocaleLowerCase()
    matches = list.filter((r) =>
      `${r.name} ${r.root} ${groupName(r.groupId)}`.toLocaleLowerCase().includes(q),
    )
    results.innerHTML = matches.length
      ? matches
          .map(
            (r, i) =>
              `<button type="button" role="option" id="repository-option-${i}" data-project="${i}" aria-selected="false" title="${h(r.root)}">${icon(r.isWorktree ? 'worktree' : 'folder', 18)}<span><strong title="${h(r.name)}">${h(r.name)}</strong><span title="${h(r.root)}">${h(r.root)}</span></span><small class="repository-group-name" title="${h(groupName(r.groupId))}">${h(groupName(r.groupId))}</small></button>`,
          )
          .join('')
      : `<p role="status">${h(t('没有匹配仓库'))}</p>`
    results.querySelectorAll<HTMLButtonElement>('[data-project]').forEach((button) => {
      button.addEventListener('click', () => {
        activeIndex = Number(button.dataset.project)
        openActive()
      })
      button.addEventListener('mouseenter', () => {
        activate(Number(button.dataset.project))
      })
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault()
        event.stopPropagation()
        host.context?.(matches[Number(button.dataset.project)], event.clientX, event.clientY)
      })
    })
    activeIndex = matches.length ? 0 : -1
    activate(activeIndex)
  }
  input.addEventListener('input', update)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return
      event.preventDefault()
      activate(activeIndex + (event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      openActive()
    }
  })
  update()
}
