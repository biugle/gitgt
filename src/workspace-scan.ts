import './workspace-scan.css'
import { nativeCall } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import { WORKSPACE_LIMITS, type Repository, type Workspace } from './lib/workspace'
import { checkbox } from './views/controls'
import type { RepositoryKey } from './repository-copy'
import type { Locale } from './lib/settings'
import { scanCatalog } from './workspace-scan-copy'
import { notify } from './shared/notice'
type Info = { root: string; name: string; isWorktree: boolean; parentRoot?: string }
type Host = {
  locale: Locale
  t: (key: RepositoryKey) => string
  state: () => Workspace
  save: (value: Workspace) => Promise<void>
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    secondaryAction?: {
      label: string
      submit: (form: HTMLFormElement) => Promise<unknown>
    },
  ) => HTMLFormElement
  open: (repo: Repository) => Promise<void>
  alive: () => boolean
}
export async function scanRepositories(host: Host) {
  const path = await nativeCall<string | null>('git_choose_directory')
  if (!path || !host.alive()) return
  const copy = await scanCatalog(host.locale)
  if (!host.alive()) return
  const clearScanNotice = notify(`${copy.正在扫描目录} ${path}`, 'loading')
  let scanned: Info[]
  try {
    scanned = await nativeCall<Info[]>('git_scan_repositories', { path })
  } finally {
    clearScanNotice()
  }
  if (!host.alive()) return
  const knownRoots = new Set(
    [...host.state().tabs, ...host.state().recent].map((repo) => repo.root),
  )
  const repos = scanned.filter((repo) => {
    if (knownRoots.has(repo.root)) return false
    knownRoots.add(repo.root)
    return true
  })
  const groups = host.state().groups
  const groupName = (id: string) =>
    host.state().groups.find((group) => group.id === id)?.name || host.t('默认分组')
  const table = (rows: string, select = false) =>
    `<div class="scan-results"><table class="scan-table"><colgroup><col class="scan-check-column"><col><col class="scan-group-column"></colgroup><thead><tr><th>${select ? `<label class="scan-select-all">${checkbox('select-all', '', true, copy.全选)}<span title="${h(copy.是否导入)}">${h(copy.是否导入)}</span></label>` : h(copy.是否导入)}</th><th>${h(copy.项目名称)}</th><th>${h(copy.分组)}</th></tr></thead><tbody>${rows}</tbody></table></div>`
  const form = host.show(
    host.t('扫描目录'),
    repos.length
      ? table(
          repos
            .map((repo, index) => {
              const selectedGroup = host.state().activeGroupId
              return `<tr><td>${checkbox('repository', String(index), true, repo.name)}</td><td><strong title="${h(repo.name)}">${h(repo.name)}</strong><small title="${h(repo.root)}">${h(repo.root)}</small></td><td><select class="text-input scan-group-select" name="group-${index}" aria-label="${h(copy.分组)} ${h(repo.name)}">${groups.map((group) => `<option value="${h(group.id)}" ${group.id === selectedGroup ? 'selected' : ''}>${h(groupName(group.id))}</option>`).join('')}</select></td></tr>`
            })
            .join(''),
          true,
        )
      : h(host.t('没有匹配仓库')),
    async (form) => {
      const selected = [
        ...form.querySelectorAll<HTMLInputElement>('input[name="repository"]:checked'),
      ].map((input) => ({
        ...repos[Number(input.value)],
        groupId: form.querySelector<HTMLSelectElement>(`[name="group-${input.value}"]`)!.value,
      }))
      if (!selected.length) throw new Error(copy.请选择项目)
      if (selected.length > WORKSPACE_LIMITS.recent)
        throw new Error(copy.导入数量上限.replace('{count}', String(WORKSPACE_LIMITS.recent)))
      if (!selected.every((item) => host.state().groups.some((group) => group.id === item.groupId)))
        throw new Error(copy.分组已删除)
      const importProjects = async (openLast: boolean) => {
        if (!host.alive()) return
        let state = host.state()
        if (
          selected.some((item) =>
            [...state.tabs, ...state.recent].some((repo) => repo.root === item.root),
          )
        )
          throw new Error(copy.项目已存在)
        if (!selected.every((item) => state.groups.some((group) => group.id === item.groupId)))
          throw new Error(copy.分组已删除)
        const imported = selected.map((info) => ({
          ...info,
          id: crypto.randomUUID(),
          openedAt: Date.now(),
        }))
        const roots = new Set(imported.map((repo) => repo.root))
        state = {
          ...state,
          recent: [...imported, ...state.recent.filter((repo) => !roots.has(repo.root))].slice(
            0,
            WORKSPACE_LIMITS.recent,
          ),
        }
        await host.save(state)
        if (openLast && imported.length) await host.open(imported[imported.length - 1])
      }
      host.show(
        copy.确认导入,
        table(
          selected
            .map(
              (repo) =>
                `<tr><td>✓</td><td><strong title="${h(repo.name)}">${h(repo.name)}</strong><small title="${h(repo.root)}">${h(repo.root)}</small></td><td><span class="scan-group-name" title="${h(groupName(repo.groupId))}">${h(groupName(repo.groupId))}</span></td></tr>`,
            )
            .join(''),
        ),
        async () => importProjects(true),
        copy.导入并打开,
        { label: copy.导入, submit: async () => importProjects(false) },
      )
    },
    copy.确认导入,
  )
  const all = form.querySelector<HTMLInputElement>('[name="select-all"]')
  const inputs = [...form.querySelectorAll<HTMLInputElement>('[name="repository"]')]
  form.addEventListener('change', (event) => {
    if (!all) return
    if (event.target === all)
      inputs.forEach((input) => {
        input.checked = all.checked
      })
    const count = inputs.filter((input) => input.checked).length
    all.checked = count === inputs.length
    all.indeterminate = count > 0 && count < inputs.length
  })
  if (!repos.length) {
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')
    if (submit) submit.disabled = true
  }
}
