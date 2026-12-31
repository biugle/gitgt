import { isCompositionKey } from './shared/keyboard'
import './workspace-recents.css'
import { escapeHtml as h } from './lib/settings'
import { icon } from './lib/icons'
import { checkbox } from './views/controls'
import type { Repository } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
type Host = {
  remote?: boolean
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
  deleteRepositories?: (repositories: Repository[]) => void
  context?: (repo: Repository, x: number, y: number, keyboardOpened?: boolean) => void
}
export function showRepositories(host: Host) {
  const { list, t, groupName, show, close, closeLabel, open } = host
  const form = show(
    t('打开仓库'),
    `<div class="repository-search-row"><input class="text-input" data-project-search type="search" role="searchbox" aria-controls="all-repositories-list" placeholder="${h(t('搜索仓库'))}" aria-label="${h(t('搜索仓库'))}" autofocus></div><div class="all-repositories" id="all-repositories-list" role="list" aria-label="${h(t('打开仓库'))}"></div><div class="visually-hidden" data-active-result aria-live="polite"></div><div class="all-repository-actions"><button type="button" class="button danger" data-delete-selected hidden>${h(t('删除'))}</button></div>`,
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
    const selectAll = document.createElement('button')
    selectAll.type = 'button'
    selectAll.className = 'icon-button all-repository-select-all'
    selectAll.dataset.selectAll = ''
    selectAll.setAttribute('aria-label', t('全选'))
    selectAll.setAttribute('aria-pressed', 'false')
    selectAll.title = t('全选')
    selectAll.innerHTML = icon('listCheck', 15)
    heading.before(header)
    header.append(heading, selectAll, closeButton)
  }
  const input = form.querySelector<HTMLInputElement>('[data-project-search]')!
  const results = form.querySelector<HTMLElement>('.all-repositories')!
  const selectAll = form.querySelector<HTMLButtonElement>('[data-select-all]')!
  const deleteSelected = form.querySelector<HTMLButtonElement>('[data-delete-selected]')!
  const activeResult = form.querySelector<HTMLElement>('[data-active-result]')!
  const selectedRoots = new Set<string>()
  let matches: Repository[] = []
  let activeIndex = -1
  let buttons: NodeListOf<HTMLButtonElement>
  const updateSelectionControls = () => {
    const selectedCount = selectedRoots.size
    deleteSelected.hidden = !host.deleteRepositories || selectedCount === 0
    deleteSelected.textContent = `${t('删除')} (${selectedCount})`
    const allSelected = matches.length > 0 && matches.every((repo) => selectedRoots.has(repo.root))
    const label = allSelected ? t('取消全选') : t('全选')
    selectAll.hidden = !host.deleteRepositories
    selectAll.setAttribute('aria-pressed', String(allSelected))
    selectAll.setAttribute('aria-label', label)
    selectAll.title = label
  }
  const activate = (index: number) => {
    if (!matches.length) {
      activeIndex = -1
      activeResult.textContent = ''
      return
    }
    const next = Math.max(0, Math.min(matches.length - 1, index))
    if (activeIndex === next) return
    buttons[activeIndex]?.setAttribute('aria-current', 'false')
    const active = buttons[next]
    activeIndex = next
    active.setAttribute('aria-current', 'true')
    activeResult.textContent = matches[next].name
    active.scrollIntoView?.({ block: 'nearest' })
  }
  const openActive = () => {
    const repo = matches[activeIndex]
    if (!repo) return
    close()
    void open(repo)
  }
  const openProjectMenu = (index: number, trigger: HTMLElement, keyboardOpened: boolean) => {
    const repo = matches[index]
    if (!repo) return
    const rect = trigger.getBoundingClientRect()
    host.context?.(repo, keyboardOpened ? rect.right : rect.left, rect.top, keyboardOpened)
  }
  const openProjectMenuAt = (index: number, x: number, y: number) => {
    const repo = matches[index]
    if (repo) host.context?.(repo, x, y)
  }
  const update = () => {
    const q = input.value.trim().toLocaleLowerCase()
    matches = list.filter((r) =>
      `${r.name} ${r.root} ${groupName(r.groupId)}`.toLocaleLowerCase().includes(q),
    )
    results.innerHTML = matches.length
      ? matches
          .map((r, i) => {
            const select = host.deleteRepositories
              ? `<label class="all-repository-select" title="${h(r.name)}">${checkbox('selectedRepositories', r.root, selectedRoots.has(r.root), r.name).replace('<input ', `<input data-select-repository="${i}" `)}</label>`
              : ''
            return `<div class="all-repository-row ${host.deleteRepositories ? 'has-selection' : ''}" role="listitem">${select}<button type="button" id="repository-option-${i}" data-project="${i}" aria-current="false" title="${h(r.root)}">${icon(r.pinned ? 'pin' : host.remote ? 'hosted' : r.isWorktree ? 'worktree' : 'folder', 18)}<span><strong title="${h(r.name)}">${h(r.name)}</strong><span title="${h(r.root)}">${h(r.root)}</span></span><small class="repository-group-name" title="${h(groupName(r.groupId))}">${h(groupName(r.groupId))}</small></button></div>`
          })
          .join('')
      : `<p role="status">${h(t('没有匹配仓库'))}</p>`
    results.querySelectorAll<HTMLInputElement>('[data-select-repository]').forEach((checkbox) => {
      const repo = matches[Number(checkbox.dataset.selectRepository)]
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selectedRoots.add(repo.root)
        else selectedRoots.delete(repo.root)
        updateSelectionControls()
      })
    })
    buttons = results.querySelectorAll<HTMLButtonElement>('[data-project]')
    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        activeIndex = Number(button.dataset.project)
        openActive()
      })
      button.addEventListener('mouseenter', () => {
        activate(Number(button.dataset.project))
      })
      if (!host.context) return
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft') return
        event.preventDefault()
        event.stopPropagation()
        openProjectMenu(Number(button.dataset.project), button, true)
      })
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault()
        event.stopPropagation()
        openProjectMenuAt(Number(button.dataset.project), event.clientX, event.clientY)
      })
    })
    activeIndex = -1
    activate(0)
    updateSelectionControls()
  }
  selectAll.addEventListener('click', () => {
    const allSelected = matches.length > 0 && matches.every((repo) => selectedRoots.has(repo.root))
    for (const repo of matches) {
      if (allSelected) selectedRoots.delete(repo.root)
      else selectedRoots.add(repo.root)
    }
    update()
  })
  deleteSelected.addEventListener('click', () => {
    const repositories = list.filter((repo) => selectedRoots.has(repo.root))
    if (repositories.length) void host.deleteRepositories?.(repositories)
  })
  input.addEventListener('input', update)
  input.addEventListener('keydown', (event) => {
    if (isCompositionKey(event)) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return
      event.preventDefault()
      activate(activeIndex + (event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      openActive()
    } else if (
      host.context &&
      event.key === 'ArrowLeft' &&
      input.selectionStart === 0 &&
      input.selectionEnd === 0 &&
      matches[activeIndex]
    ) {
      const trigger = buttons[activeIndex]
      if (trigger) {
        event.preventDefault()
        openProjectMenu(activeIndex, trigger, true)
      }
    }
  })
  update()
}
