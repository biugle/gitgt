import './workspace-clone.css'
import { api, nativeCall } from './lib/api'
import { escapeHtml as h } from './lib/settings'
import { icon } from './lib/icons'
import { checkbox } from './views/controls'
import type { RepositoryKey } from './repository-copy'

type Info = { root: string; name: string; isWorktree: boolean; parentRoot?: string }
type Host = {
  t: (key: RepositoryKey) => string
  show: (
    title: string,
    body: string,
    submit: (form: HTMLFormElement) => Promise<unknown>,
    button: string,
    cancel?: () => void,
  ) => HTMLFormElement
  source?: { https: string; ssh: string; groups: { id: string; name: string }[]; groupId: string }
  open: (info: Info, groupId?: string) => Promise<void>
  alive: (form: HTMLFormElement) => boolean
  error: (error: unknown) => void
}
function cloneName(value: string): string | null {
  const text = value.trim()
  if (!text || text.length > 4096 || /[\x00-\x20]/.test(text) || text.startsWith('-')) return null
  let path: string
  try {
    const url = new URL(text)
    if (
      !['https:', 'http:', 'ssh:', 'git:', 'file:'].includes(url.protocol) ||
      (url.protocol !== 'file:' && !url.hostname)
    )
      return null
    path = decodeURIComponent(url.pathname)
  } catch {
    const scp = /^(?:[\w.-]+@)?[\w.-]+:(.+)$/.exec(text)
    if (!scp) return null
    path = scp[1]
  }
  const name = path
    .replace(/\/+$/, '')
    .split('/')
    .at(-1)
    ?.replace(/\.git$/i, '')
  return name && name !== '.' && name !== '..' && !/[\\<>:"|?*]/.test(name) ? name : null
}
export function openCloneDialog(host: Host) {
  const { t } = host
  const requestId = crypto.randomUUID()
  let discovery: string | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    verifiedSource = ''
  const cancel = () => {
    clearTimeout(timer)
    void nativeCall('git_cancel_clone', { requestId }).catch(() => {})
    if (discovery) void nativeCall('git_cancel_clone', { requestId: discovery }).catch(() => {})
  }
  const sourceExamples =
    'https://github.com/owner/repository.git · git@github.com:owner/repository.git · git://example.com/repository.git'
  const form = host.show(
    t('克隆仓库'),
    `${host.source ? `<div class="hosted-row"><select aria-label="${h(t('源地址'))}" name="transport">${host.source.https ? '<option>HTTPS</option>' : ''}${host.source.ssh ? '<option>SSH</option>' : ''}</select><select aria-label="${h(t('分组名称'))}" name="group">${host.source.groups.map((g) => `<option value="${h(g.id)}" ${g.id === host.source!.groupId ? 'selected' : ''}>${h(g.name)}</option>`).join('')}</select></div>` : ''}<label>${h(t('源地址'))}<div class="clone-source-field"><input class="text-input" name="url" required maxlength="4096" placeholder="${h(sourceExamples)}" title="${h(sourceExamples)}" autofocus autocapitalize="none" autocorrect="off" spellcheck="false"><span class="clone-source-state" data-source-state="empty" role="status" aria-live="polite"></span></div></label><label>${h(t('目标路径'))}<div class="path-field"><input name="destination" class="text-input" required maxlength="4096" disabled autocapitalize="none" autocorrect="off" spellcheck="false"><button type="button" class="button secondary" data-pick-destination disabled aria-label="${h(t('选择目录'))}" title="${h(t('选择目录'))}">${icon('folder', 16)}</button></div></label><label>${h(t('名称'))}<input name="name" class="text-input" maxlength="100" disabled autocapitalize="none" autocorrect="off" spellcheck="false"></label><details class="clone-advanced"><summary>${h(t('高级选项'))}</summary><label>${h(t('检出分支'))}<input name="branch" class="text-input" placeholder="${h(t('默认分支'))}" list="clone-branches" autocapitalize="none" autocorrect="off" spellcheck="false"><datalist id="clone-branches"></datalist></label><label class="checkbox-label">${checkbox('submodules', 'on', false, t('递归子模块'))}${h(t('递归子模块'))}</label></details>`,
    async () => {
      if (verifiedSource !== url.value.trim() || !cloneName(url.value)) return
      const data = new FormData(form)
      window.dispatchEvent(new CustomEvent('gitgt:operation', { detail: t('克隆仓库') + '…' }))
      try {
        const info = await nativeCall<Info>('git_clone_repository', {
          url: verifiedSource,
          destination: destination.value.trim(),
          branch: String(data.get('branch') || '').trim() || null,
          recurseSubmodules: data.has('submodules'),
          requestId,
        })
        if (host.alive(form))
          await host.open(
            { ...info, name: name.value.trim() || info.name },
            host.source ? String(data.get('group')) : undefined,
          )
      } finally {
        window.dispatchEvent(new CustomEvent('gitgt:operation', { detail: '' }))
      }
    },
    t('克隆仓库'),
    cancel,
  )
  const field = (key: string) => form.elements.namedItem(key) as HTMLInputElement
  const url = field('url'),
    destination = field('destination'),
    name = field('name')
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!,
    pick = form.querySelector<HTMLButtonElement>('[data-pick-destination]')!
  const error = form.querySelector<HTMLElement>('.form-error')!
  const sourceState = form.querySelector<HTMLElement>('[data-source-state]')!
  const setSourceState = (state: 'empty' | 'loading' | 'valid' | 'invalid') => {
    sourceState.dataset.sourceState = state
    sourceState.innerHTML =
      state === 'empty'
        ? ''
        : icon(state === 'loading' ? 'refresh' : state === 'valid' ? 'check' : 'close', 16)
    sourceState.setAttribute(
      'aria-label',
      state === 'loading'
        ? t('校验仓库地址')
        : state === 'valid'
          ? t('仓库地址有效')
          : state === 'invalid'
            ? t('克隆地址不可用')
            : '',
    )
  }
  let base = '',
    automaticDestination = '',
    automaticName = ''
  const update = () => {
    const suggested = cloneName(url.value),
      valid = Boolean(suggested && verifiedSource === url.value.trim())
    pick.disabled = destination.disabled = name.disabled = !valid
    if (valid && suggested) {
      if (!name.value || name.value === automaticName) name.value = automaticName = suggested
      if (base && (!destination.value || destination.value === automaticDestination))
        destination.value =
          automaticDestination = `${base.replace(/[\\/]$/, '')}${base.includes('\\') ? '\\' : '/'}${name.value || suggested}`
    }
    submit.disabled = !valid || !destination.value.trim()
  }
  const verify = async () => {
    const source = url.value.trim()
    if (!cloneName(source) || !host.alive(form)) return
    const current = crypto.randomUUID()
    discovery = current
    setSourceState('loading')
    try {
      const branches = await nativeCall<string[]>('git_clone_branches', {
        url: source,
        requestId: current,
      })
      if (!host.alive(form) || discovery !== current || url.value.trim() !== source) return
      verifiedSource = source
      setSourceState('valid')
      error.textContent = ''
      form.querySelector('#clone-branches')!.innerHTML = branches
        .map((branch) => `<option value="${h(branch)}"></option>`)
        .join('')
      update()
    } catch (failure) {
      if (host.alive(form) && discovery === current && url.value.trim() === source) {
        verifiedSource = ''
        setSourceState('invalid')
        error.textContent = t('克隆地址不可用')
        update()
      }
    }
  }
  url.addEventListener('input', () => {
    clearTimeout(timer)
    if (discovery) void nativeCall('git_cancel_clone', { requestId: discovery }).catch(() => {})
    discovery = undefined
    verifiedSource = ''
    setSourceState(url.value.trim() ? (cloneName(url.value) ? 'loading' : 'invalid') : 'empty')
    error.textContent = ''
    update()
    if (cloneName(url.value)) timer = setTimeout(() => void verify(), 350)
  })
  const source = host.source
  if (source) {
    const transport = field('transport')
    const choose = () => {
      url.value = transport.value === 'SSH' ? source.ssh : source.https
      url.dispatchEvent(new Event('input'))
    }
    transport.addEventListener('change', choose)
    choose()
  }
  name.addEventListener('input', update)
  destination.addEventListener('input', update)
  form.addEventListener('gitgt:dialog-idle', update)
  pick.addEventListener('click', () => {
    if (pick.disabled) return
    void api
      .chooseDirectory()
      .then((path) => {
        if (path && host.alive(form)) {
          base = path
          destination.value = automaticDestination = ''
          update()
        }
      })
      .catch(host.error)
  })
  void api
    .loadPreferences()
    .then(async (preferences) => {
      const folder = preferences.defaultCloneDirectory || (await api.defaultCloneDirectory())
      if (host.alive(form)) {
        base = folder
        update()
      }
    })
    .catch(host.error)
  update()
}
