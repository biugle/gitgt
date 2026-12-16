import './workspace-delete.css'
import { api } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import { checkbox } from './views/controls'
import { presentDialog } from './shared/dialog'
import type { Repository, Workspace } from './lib/workspace'
import type { RepositoryKey } from './repository-copy'
import type { Key } from './i18n'
import { recordCapturedError } from './lib/error-log-api'

type FolderConfirmation = (repositories: Repository[]) => Promise<boolean>

const rootSignature = (repositories: Repository[]) =>
  [...new Set(repositories.map((repository) => repository.root))].sort().join('\0')

/** Shared bounded project details for interactive group-count tooltips. */
export function projectTooltipAttributes(repositories: Repository[]) {
  if (!repositories.length) return ''
  const projects = repositories.slice(0, 100).map((repository) => ({
    name: repository.name.replace(/[\r\n]/g, ' ').slice(0, 160),
    path: repository.root.replace(/[\r\n]/g, ' ').slice(0, 512),
  }))
  const lines = projects.map((project) => `${project.name} · ${project.path}`)
  if (repositories.length > projects.length)
    lines.push(`… ${repositories.length - projects.length} more`)
  return `data-tip="${h(lines.join('\n'))}" data-tip-projects="${h(JSON.stringify({ projects, more: repositories.length - projects.length }))}" data-tip-interactive="true"${repositories.length > 8 ? ' data-tip-omitted="true"' : ''}`
}

/** Use the same compact, text-clickable local-folder option in every deletion dialog. */
export function folderDeletionOption(label: string) {
  const option = document.createElement('label')
  option.className = 'checkbox-label danger folder-delete-option'
  option.innerHTML = `${checkbox('deleteFiles', 'on', false, label)}<span>${h(label)}</span>`
  return option
}

/** Require a separate confirmation as soon as local-folder deletion is selected. */
export function bindFolderDeletionConfirmation(
  form: HTMLFormElement,
  input: HTMLInputElement,
  repositories: () => Repository[],
  confirm: FolderConfirmation,
) {
  let confirmedRoots = ''
  let pending = false
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
  const ask = async (targets: Repository[]) => {
    if (pending) return false
    const signature = rootSignature(targets)
    if (!signature) {
      confirmedRoots = signature
      return true
    }
    pending = true
    input.disabled = true
    if (submit) submit.disabled = true
    try {
      const accepted = await confirm(targets)
      confirmedRoots = accepted ? signature : ''
      if (!accepted) input.checked = false
      return accepted
    } catch (error) {
      input.checked = false
      throw error
    } finally {
      pending = false
      input.disabled = false
      if (submit) submit.disabled = false
    }
  }
  input.addEventListener('change', () => {
    if (!input.checked) {
      confirmedRoots = ''
      return
    }
    void ask(repositories()).catch((error) =>
      recordCapturedError(
        error,
        'folder-deletion-confirmation',
        'Could not confirm local folder deletion.',
      ),
    )
  })
  return async (targets = repositories()) => {
    if (!input.checked) return true
    const signature = rootSignature(targets)
    if (signature === confirmedRoots) return true
    return ask(targets)
  }
}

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
    removeRepository?: (root: string, deleteFiles: boolean) => Promise<Workspace>
    closeRepositories?: (roots: string[]) => Promise<void>
    confirmFolderDeletion?: (repositories: Repository[]) => Promise<boolean>
  },
) {
  let ensureFolderConfirmation: (targets?: Repository[]) => Promise<boolean> = async () => false
  const form = host.show(
    host.t('删除项目'),
    `<p>${h(host.t('删除项目说明'))}</p><p class="worktree-path">${h(repo.root)}</p>`,
    async (form) => {
      const deleteFiles = new FormData(form).has('deleteFiles')
      if (deleteFiles && !(await ensureFolderConfirmation([repo]))) return
      await host.closeRepositories?.([repo.root])
      const workspace = await (host.removeRepository ?? api.removeRepository)(
        repo.root,
        deleteFiles,
      )
      host.receive(workspace)
    },
    host.t('删除'),
    true,
  )
  const option = folderDeletionOption(host.t('删除本地文件夹'))
  form.closest('dialog')?.querySelector('.dialog-actions [data-cancel]')?.before(option)
  const input = form.querySelector<HTMLInputElement>('[name="deleteFiles"]')!
  if (host.confirmFolderDeletion)
    ensureFolderConfirmation = bindFolderDeletionConfirmation(
      form,
      input,
      () => [repo],
      host.confirmFolderDeletion,
    )
}

export function confirmFolderDeletion(
  repositories: Repository[],
  host: {
    t: (key: RepositoryKey) => string
    common: (key: Key) => string
    registerFinish: (finish: (confirmed: boolean) => void) => void
    clearFinish: (finish: (confirmed: boolean) => void) => void
  },
): Promise<boolean> {
  if (!repositories.length) return Promise.resolve(true)
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'repository-dialog folder-delete-confirm'
    dialog.setAttribute('aria-label', host.t('确认删除本地文件夹'))
    dialog.innerHTML = `<form><h2>${h(host.t('确认删除本地文件夹'))}</h2><div class="repository-dialog-body"><p class="danger">${h(host.t('删除文件夹说明'))}</p></div><div class="dialog-actions"><button type="button" class="button secondary" data-cancel>${h(host.common('取消'))}</button><button type="submit" class="button danger">${h(host.t('删除'))}</button></div></form>`
    document.body.append(dialog)
    const dismiss = presentDialog(dialog)
    let settled = false
    const finish = (confirmed: boolean) => {
      if (settled) return
      settled = true
      dismiss()
      dialog.remove()
      host.clearFinish(finish)
      resolve(confirmed)
    }
    host.registerFinish(finish)
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      finish(false)
    })
    dialog.querySelector('[data-cancel]')?.addEventListener('click', () => finish(false))
    dialog.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault()
      finish(true)
    })
  })
}

export function deleteRepositories(
  repositories: Repository[],
  host: {
    t: (key: RepositoryKey) => string
    show: (
      title: string,
      body: string,
      submit: (form: HTMLFormElement) => Promise<unknown>,
      button: string,
      cancelRequest?: () => void,
      danger?: boolean,
    ) => HTMLFormElement
    closeRepositories: (roots: string[]) => Promise<void>
    removeRepository: (root: string, deleteFiles: boolean) => Promise<Workspace>
    receiveWorkspace: (state: Workspace) => void
    confirmFolderDeletion: (repositories: Repository[]) => Promise<boolean>
    render: () => void
  },
) {
  if (!repositories.length) return
  const unique = [
    ...new Map(repositories.map((repository) => [repository.root, repository])).values(),
  ]
  let ensureFolderConfirmation: (targets?: Repository[]) => Promise<boolean> = async () => false
  const form = host.show(
    host.t('删除项目'),
    `<p>${h(host.t('删除项目说明'))}</p><div class="bulk-confirm-list bulk-project-confirm-list" role="list">${unique
      .map(
        (repository) =>
          `<div class="bulk-confirm-row bulk-project-confirm-row" role="listitem"><strong title="${h(repository.name)}">${h(repository.name)}</strong><span title="${h(repository.root)}">${h(repository.root)}</span></div>`,
      )
      .join('')}</div>`,
    async (form) => {
      const deleteFiles = new FormData(form).has('deleteFiles')
      if (deleteFiles && !(await ensureFolderConfirmation(unique))) return
      await host.closeRepositories(unique.map((repository) => repository.root))
      let removed = 0
      for (const repository of unique) {
        try {
          const next = await host.removeRepository(repository.root, deleteFiles)
          host.receiveWorkspace(next)
          removed++
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          throw new Error(
            `${host.t('批量删除部分失败')} (${removed}/${unique.length})\n${repository.root}\n${reason}`,
          )
        }
      }
      host.render()
    },
    host.t('删除'),
    undefined,
    true,
  )
  const dialog = form.closest('dialog')
  const cancel = dialog?.querySelector('.dialog-actions [data-cancel]')
  const option = folderDeletionOption(host.t('删除本地文件夹'))
  option.classList.add('bulk-delete-files-option')
  cancel?.before(option)
  ensureFolderConfirmation = bindFolderDeletionConfirmation(
    form,
    option.querySelector<HTMLInputElement>('[name="deleteFiles"]')!,
    () => unique,
    host.confirmFolderDeletion,
  )
}
