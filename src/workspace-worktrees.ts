import { nativeCall } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import type { Repository, Workspace } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
import type { PopupAnchor } from './shared/popup'
type Worktree = {
  path: string
  name?: string
  head: string
  branch: string
  locked?: boolean
  prunable?: boolean
  isMain?: boolean
}
type Item = {
  label: string
  action: () => void
  disabled?: boolean
  danger?: boolean
  hint?: string
  onContext?: () => void
}
type Host = {
  state: () => Workspace
  activeRoot: () => string | null
  disposed: () => boolean
  epoch: () => number
  groupName: (id: string) => string
  t: (key: RepositoryKey) => string
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    danger?: boolean,
  ) => HTMLFormElement
  menu: (title: string, items: Item[], anchor?: PopupAnchor) => void
  error: (error: unknown) => void
  save: (state: Workspace) => Promise<void>
  open: (repo: Pick<Repository, 'root' | 'groupId'> & Partial<Repository>) => Promise<void>
}
export class Worktrees {
  constructor(private host: Host) {}
  private openWorktree(repo: Repository, w: Worktree) {
    const saved =
      this.host.state().tabs.find((r) => r.root === w.path) ||
      this.host.state().recent.find((r) => r.root === w.path)
    return this.host.open({
      ...saved,
      root: w.path,
      name: saved?.name || w.name,
      groupId: saved?.groupId || repo.groupId,
      isWorktree: true,
      parentRoot: saved?.parentRoot || repo.parentRoot || repo.root,
    })
  }
  async worktrees(repo: Repository, anchor?: PopupAnchor) {
    const epoch = this.host.epoch()
    try {
      const list = await nativeCall<Worktree[]>('git_worktree_list', { root: repo.root })
      if (
        this.host.disposed() ||
        this.host.activeRoot() !== repo.root ||
        epoch !== this.host.epoch()
      )
        return
      const extras = list.filter((w) => !w.isMain)
      this.host.menu(
        this.host.t('工作树'),
        [
          { label: this.host.t('创建工作树'), action: () => this.createWorktree(repo) },
          ...extras.map((w) => ({
            label: `${w.name || w.branch || w.head.slice(0, 8)} · ${w.path}`,
            action: () => void this.openWorktree(repo, w),
            onContext: () =>
              this.host.menu(w.name || w.path, [
                {
                  label: this.host.t('打开'),
                  action: () => void this.openWorktree(repo, w),
                },
                {
                  label: this.host.t('修复清理登记'),
                  disabled: !!w.locked,
                  action: () => {
                    void nativeCall('git_worktree_maintain', { root: repo.root, path: w.path })
                      .then(() => this.worktrees(repo, anchor))
                      .catch((error) => this.host.error(error))
                  },
                },
                {
                  label: this.host.t('删除'),
                  danger: true,
                  disabled:
                    !!w.locked ||
                    !!w.prunable ||
                    this.host.state().tabs.some((tab) => tab.root === w.path),
                  hint: w.locked
                    ? this.host.t('工作树锁定说明')
                    : w.prunable
                      ? this.host.t('工作树失效说明')
                      : this.host.state().tabs.some((tab) => tab.root === w.path)
                        ? this.host.t('工作树打开说明')
                        : undefined,
                  action: () =>
                    this.host.show(
                      this.host.t('删除'),
                      `<p>${h(this.host.t('删除工作树确认'))}</p><p class="worktree-path">${h(w.path)}</p>`,
                      async () => {
                        await nativeCall('git_worktree_remove', {
                          root: repo.root,
                          path: w.path,
                          force: false,
                          expectedHead: w.head,
                        })
                        await this.host.save({
                          ...this.host.state(),
                          recent: this.host.state().recent.filter((r) => r.root !== w.path),
                        })
                      },
                      this.host.t('删除'),
                      true,
                    ),
                },
                {
                  label: this.host.t('强制删除'),
                  danger: true,
                  disabled:
                    !!w.locked ||
                    !!w.prunable ||
                    this.host.state().tabs.some((tab) => tab.root === w.path),
                  hint: w.locked
                    ? this.host.t('工作树锁定说明')
                    : w.prunable
                      ? this.host.t('工作树失效说明')
                      : this.host.state().tabs.some((tab) => tab.root === w.path)
                        ? this.host.t('工作树打开说明')
                        : undefined,
                  action: () =>
                    this.host.show(
                      this.host.t('强制删除'),
                      `<p>${h(this.host.t('强制删除工作树确认'))}</p><p class="worktree-path">${h(w.path)}</p>`,
                      async () => {
                        await nativeCall('git_worktree_remove', {
                          root: repo.root,
                          path: w.path,
                          force: true,
                          expectedHead: w.head,
                        })
                        await this.host.save({
                          ...this.host.state(),
                          recent: this.host.state().recent.filter((r) => r.root !== w.path),
                        })
                      },
                      this.host.t('强制删除'),
                      true,
                    ),
                },
              ]),
          })),
          ...(extras.length
            ? []
            : [{ label: this.host.t('没有工作树'), action: () => {}, disabled: true }]),
        ],
        anchor,
      )
    } catch (error) {
      if (
        !this.host.disposed() &&
        this.host.activeRoot() === repo.root &&
        epoch === this.host.epoch()
      )
        this.host.error(error)
    }
  }
  private createWorktree(repo: Repository) {
    const source = repo.parentRoot || repo.root
    const basename = source.split(/[\\/]/).at(-1) || 'repository'
    const initialName = `${basename.slice(0, 40)}-${crypto.randomUUID()}`
    const separator = source.includes('\\') ? '\\' : '/'
    const home = `${source.replace(/[\\/][^\\/]+$/, '')}${separator}.gitgt-worktrees${separator}${basename}`
    let automaticPath = `${home}${separator}${initialName}`,
      automaticBranch = initialName
    const form = this.host.show(
      this.host.t('创建工作树'),
      `<label>${h(this.host.t('工作树名称'))}<input class="text-input" name="name" required maxlength="100" value="${h(initialName)}" autofocus></label><label>${h(this.host.t('创建方式'))}<select name="mode" aria-label="${h(this.host.t('创建方式'))}"><option value="new">${h(this.host.t('创建新分支'))}</option><option value="existing">${h(this.host.t('已有分支方式'))}</option></select></label><label data-new>${h(this.host.t('新分支'))}<input name="branch" class="text-input" required maxlength="200" value="${h(initialName)}"></label><label data-existing hidden>${h(this.host.t('已有本地分支'))}<select name="existing" aria-label="${h(this.host.t('已有本地分支'))}" disabled></select></label><label data-base>${h(this.host.t('基于引用'))}<select name="base" aria-label="${h(this.host.t('基于引用'))}"><option value="HEAD">HEAD</option><option value="__commit">${h(this.host.t('指定提交'))}</option></select></label><label data-commit hidden>SHA<input class="text-input" name="commit" maxlength="64" pattern="[a-fA-F0-9]{7,64}"></label><label>${h(this.host.t('目标路径'))}<input name="destination" class="text-input" required maxlength="4096" value="${h(automaticPath)}"></label><label>${h(this.host.t('移至分组'))}<select name="groupId" aria-label="${h(this.host.t('移至分组'))}">${this.host
        .state()
        .groups.map(
          (group) =>
            `<option value="${h(group.id)}" ${group.id === repo.groupId ? 'selected' : ''}>${h(this.host.groupName(group.id))}</option>`,
        )
        .join('')}</select></label>`,
      async (form) => {
        const data = new FormData(form)
        const tree = await nativeCall<Worktree>('git_worktree_create', {
          root: repo.root,
          name: String(data.get('name')).trim(),
          branch:
            String(
              data.get(data.get('mode') === 'existing' ? 'existing' : 'branch') || '',
            ).trim() || null,
          createNewBranch: data.get('mode') !== 'existing',
          base:
            data.get('mode') === 'existing'
              ? null
              : data.get('base') === '__commit'
                ? String(data.get('commit') || '').trim()
                : String(data.get('base')),
          destination: String(data.get('destination') || '').trim() || null,
        })
        await this.host.open({
          root: tree.path,
          name: String(data.get('name')).trim() || tree.name,
          groupId: String(data.get('groupId')),
          isWorktree: true,
          parentRoot: source,
        })
      },
      this.host.t('创建'),
    )
    const name = form.elements.namedItem('name') as HTMLInputElement,
      branch = form.elements.namedItem('branch') as HTMLInputElement,
      destination = form.elements.namedItem('destination') as HTMLInputElement,
      base = form.elements.namedItem('base') as HTMLSelectElement,
      mode = form.elements.namedItem('mode') as HTMLSelectElement,
      existing = form.elements.namedItem('existing') as HTMLSelectElement
    name.addEventListener('input', () => {
      if (branch.value === automaticBranch) branch.value = automaticBranch = name.value
      if (destination.value === automaticPath)
        destination.value = automaticPath = `${home}${separator}${name.value}`
    })
    const updateMode = () => {
      const isNew = mode.value === 'new'
      form.querySelector<HTMLElement>('[data-new]')!.hidden = !isNew
      form.querySelector<HTMLElement>('[data-base]')!.hidden = !isNew
      form.querySelector<HTMLElement>('[data-existing]')!.hidden = isNew
      branch.required = isNew
      branch.disabled = !isNew
      base.disabled = !isNew
      existing.disabled = isNew
      existing.required = !isNew
      const custom = isNew && base.value === '__commit'
      form.querySelector<HTMLElement>('[data-commit]')!.hidden = !custom
      ;(form.elements.namedItem('commit') as HTMLInputElement).required = custom
    }
    mode.addEventListener('change', updateMode)
    base.addEventListener('change', updateMode)
    void nativeCall<{ branches: { name: string; kind: string }[] }>('git_branches', {
      root: repo.root,
    })
      .then(({ branches }) => {
        if (!form.isConnected) return
        existing.innerHTML = branches
          .filter((branch) => branch.kind === 'local')
          .slice(0, 500)
          .map((branch) => `<option value="${h(branch.name)}">${h(branch.name)}</option>`)
          .join('')
        const selected = base.value
        base.innerHTML =
          `<option value="HEAD">HEAD</option>` +
          branches
            .slice(0, 500)
            .map(
              (branch) =>
                `<option value="${h(`refs/${branch.kind === 'remote' ? 'remotes' : 'heads'}/${branch.name}`)}">${h(branch.name)}</option>`,
            )
            .join('') +
          `<option value="__commit">${h(this.host.t('指定提交'))}</option>`
        base.value = selected
      })
      .catch((error) => {
        if (form.isConnected) this.host.error(error)
      })
  }
}
