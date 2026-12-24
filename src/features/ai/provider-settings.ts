import { icon } from '../../lib/icons'
import { h, row } from '../../views/controls'
import type { Key } from '../../i18n'
import { aiApi, errorMessage } from './api'
import {
  invalidateConnectionTests,
  prepareConnectionTest,
  runConnectionTest,
  setAiResult,
} from './connection-test'
import type { AiPreferences, AiProvider, AiRoute } from './preferences'

const compatibleAgents = {
  codex: 'Codex',
  claude: 'Claude Code',
  opencode: 'OpenCode',
  gemini: 'Gemini CLI',
  copilot: 'GitHub Copilot',
  cursor: 'Cursor Agent',
}
const MAX_PROVIDERS = 12
const MAX_MODELS = 40
let open = false
let selectedId = ''
type Translator = (key: Key) => string

export function renderProviderSettings(t: Translator) {
  const field = (name: string, label: string, placeholder: string, max: number, type = 'text') =>
    `<input class="text-input" data-provider-${name} aria-label="${h(label)}" placeholder="${h(placeholder)}" maxlength="${max}" type="${type}" autocomplete="off">`
  return `<details class="ai-settings-detail" data-provider-section ${open ? 'open' : ''}>
    <summary><span class="ai-disclosure-chevron">${icon('chevron', 12)}</span>${h(t('自定义模型供应商'))}</summary>
    <div class="ai-provider-card">
      <div class="ai-provider-toolbar">
        <div class="ai-provider-tabs" data-provider-tabs></div>
        <button class="button secondary ai-provider-add" type="button" data-provider-add disabled>${icon('plus', 13)}${h(t('新增供应商'))}</button>
      </div>
      <div data-provider-form class="ai-provider-form" hidden>
        ${row(h(t('供应商名称')), field('name', t('供应商名称'), t('供应商名称'), 80))}
        ${row(
          h(t('兼容 Agent')),
          `<select data-provider-agents multiple size="3" aria-label="${h(t('兼容 Agent'))}">${Object.entries(
            compatibleAgents,
          )
            .map(([id, name]) => `<option value="${id}">${name}</option>`)
            .join('')}</select>`,
        )}
        ${row('Base URL', field('url', 'Base URL', 'https://api.example.com/v1', 2048, 'url'))}
        ${row('API Key', `<div class="ai-provider-key">${field('key', 'API Key', t('输入密钥'), 8192, 'password')}<button type="button" class="text-button" data-provider-show-key>${h(t('显示密钥'))}</button><button type="button" class="text-button danger" data-provider-clear-key>${h(t('清除密钥'))}</button></div>`)}
        <div class="ai-provider-models">
          <div class="ai-provider-model-heading"><span>${h(t('模型'))}</span><button type="button" class="button secondary" data-provider-add-model>${icon('plus', 12)}${h(t('添加模型'))}</button></div>
          <div data-provider-model-list class="ai-provider-model-list"></div>
        </div>
        <div class="ai-row ai-test-row" data-ai-test-row>
          <span data-ai-test-result role="status"></span>
          <button type="button" class="button secondary" data-provider-test disabled>${h(t('测试'))}</button>
        </div>
        <p data-provider-feedback class="ai-provider-feedback" role="status"></p>
        <div class="ai-provider-footer">
          <button type="button" class="button danger" data-provider-delete>${h(t('删除供应商'))}</button>
          <div class="ai-row"><button type="button" class="button secondary" data-provider-cancel>${h(t('取消'))}</button><button type="button" class="button primary" data-provider-save>${h(t('保存供应商'))}</button></div>
        </div>
      </div>
    </div>
  </details>`
}

export function bindProviderSettings(
  panel: HTMLElement,
  settings: AiPreferences,
  save: (next: Partial<AiPreferences>) => Promise<boolean>,
  t: Translator,
  onNotice?: (status: 'success' | 'error', text: string) => void,
) {
  const section = panel.querySelector<HTMLDetailsElement>('[data-provider-section]')!
  const tabs = section.querySelector<HTMLElement>('[data-provider-tabs]')!
  const form = section.querySelector<HTMLElement>('[data-provider-form]')!
  const name = form.querySelector<HTMLInputElement>('[data-provider-name]')!
  const url = form.querySelector<HTMLInputElement>('[data-provider-url]')!
  const key = form.querySelector<HTMLInputElement>('[data-provider-key]')!
  const agents = form.querySelector<HTMLSelectElement>('[data-provider-agents]')!
  const models = form.querySelector<HTMLElement>('[data-provider-model-list]')!
  const feedback = form.querySelector<HTMLElement>('[data-provider-feedback]')!
  const addButton = section.querySelector<HTMLButtonElement>('[data-provider-add]')!
  const addModelButton = form.querySelector<HTMLButtonElement>('[data-provider-add-model]')!
  const saveButton = form.querySelector<HTMLButtonElement>('[data-provider-save]')!
  const cancelButton = form.querySelector<HTMLButtonElement>('[data-provider-cancel]')!
  const deleteButton = form.querySelector<HTMLButtonElement>('[data-provider-delete]')!
  const testButton = form.querySelector<HTMLButtonElement>('[data-provider-test]')!
  const showKey = form.querySelector<HTMLButtonElement>('[data-provider-show-key]')!
  const clearKey = form.querySelector<HTMLButtonElement>('[data-provider-clear-key]')!
  let edited: AiProvider | undefined
  let busy = false
  const providerButtons = new Map<string, HTMLButtonElement>()
  const getModels = () => [
    ...new Set(
      Array.from(models.querySelectorAll<HTMLInputElement>('input'))
        .flatMap((input) => input.value.split(';').map((model) => model.trim()))
        .filter(Boolean),
    ),
  ]
  const getAgents = () => {
    const selected = Array.from(agents.selectedOptions, (option) => option.value)
    return selected.length ? selected : [edited?.agent ?? settings.agent].filter(Boolean)
  }
  const savedProvider = () => settings.providers.find((provider) => provider.id === edited?.id)
  const draft = (): AiProvider | undefined =>
    edited && {
      id: edited.id,
      name: name.value.trim(),
      agent: getAgents()[0] ?? edited.agent,
      agents: getAgents(),
      baseUrl: url.value.trim(),
      models: getModels(),
    }
  const dirty = () =>
    Boolean(
      edited &&
      (!savedProvider() ||
        JSON.stringify(draft()) !== JSON.stringify(savedProvider()) ||
        key.value.trim()),
    )
  const testRoute = (): AiRoute => {
    const saved = savedProvider()
    return {
      agent: saved?.agent ?? getAgents()[0] ?? '',
      provider: edited?.id ?? '',
      model:
        saved?.models.includes(settings.model) && settings.provider === saved.id
          ? settings.model
          : (saved?.models[0] ?? getModels()[0] ?? ''),
      effort: '',
    }
  }
  const testProviderConfig = () => {
    if (!edited || !dirty()) return undefined
    return {
      id: edited.id,
      agent: getAgents()[0] ?? edited.agent,
      agents: getAgents(),
      baseUrl: url.value.trim(),
      apiKey: key.value.trim(),
    }
  }
  const updateControls = () => {
    const unsaved = dirty()
    const saved = savedProvider()
    addButton.disabled = busy || unsaved || settings.providers.length >= MAX_PROVIDERS
    for (const button of providerButtons.values()) button.disabled = busy || unsaved
    saveButton.disabled = busy || !unsaved
    cancelButton.disabled = busy || !unsaved
    deleteButton.hidden = !saved
    deleteButton.disabled = busy
    clearKey.hidden = !saved
    clearKey.disabled = busy
    showKey.disabled = busy
    name.disabled = url.disabled = key.disabled = agents.disabled = busy
    addModelButton.disabled = busy || models.childElementCount >= MAX_MODELS
    for (const field of models.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      'input,button',
    ))
      field.disabled = busy
    const route = testRoute()
    const localhost = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(
      url.value.trim(),
    )
    testButton.dataset.tip = route.model ? `${t('测试')} · ${route.model}` : t('测试')
    prepareConnectionTest(
      testButton,
      unsaved ? { ...route, model: '' } : route,
      Boolean(!busy && url.value.trim() && (saved || key.value.trim() || localhost)),
      t,
      'provider',
    )
  }
  const addModel = (value = '') => {
    if (models.childElementCount >= MAX_MODELS) return
    const line = document.createElement('div')
    line.className = 'ai-provider-model-row'
    const input = document.createElement('input')
    input.className = 'text-input'
    input.placeholder = t('模型 ID')
    input.setAttribute('aria-label', t('模型 ID'))
    input.maxLength = 200
    input.value = value
    input.addEventListener('input', updateControls)
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'icon-button ai-provider-remove-model'
    remove.setAttribute('aria-label', t('移除模型'))
    remove.dataset.tip = t('移除模型')
    remove.innerHTML = icon('close', 13)
    remove.addEventListener('click', () => {
      line.remove()
      updateControls()
    })
    line.append(input, remove)
    models.append(line)
    return input
  }
  const revealSelectedProvider = () => {
    const button = edited && providerButtons.get(edited.id)
    if (!button || !section.open) return
    const viewport = tabs.getBoundingClientRect()
    const selected = button.getBoundingClientRect()
    if (selected.top < viewport.top) tabs.scrollTop += selected.top - viewport.top - 3
    else if (selected.bottom > viewport.bottom)
      tabs.scrollTop += selected.bottom - viewport.bottom + 3
  }
  const renderTabs = () => {
    if (!settings.providers.length) {
      const empty = document.createElement('span')
      empty.className = 'ai-provider-empty'
      empty.textContent = t('尚无自定义供应商')
      tabs.append(empty)
    }
    for (const provider of settings.providers) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ai-provider-tab'
      const title = provider.name || provider.baseUrl || t('供应商名称')
      button.dataset.tip = title
      button.setAttribute('aria-label', title)
      button.setAttribute('aria-pressed', 'false')
      button.insertAdjacentHTML('beforeend', icon('server', 16))
      const label = document.createElement('span')
      label.textContent = title
      button.append(label)
      button.addEventListener('click', () => selectProvider(provider))
      providerButtons.set(provider.id, button)
      tabs.append(button)
    }
  }
  const selectProvider = (provider?: AiProvider) => {
    edited = provider
    if (provider && settings.providers.some((item) => item.id === provider.id))
      selectedId = provider.id
    form.hidden = !provider
    name.value = provider?.name ?? ''
    url.value = provider?.baseUrl ?? ''
    const selectedAgents = provider?.agents?.length
      ? provider.agents
      : [provider?.agent ?? settings.agent]
    for (const option of agents.options) option.selected = selectedAgents.includes(option.value)
    agents.dispatchEvent(new Event('change'))
    key.value = ''
    key.type = 'password'
    key.placeholder = savedProvider() ? t('保留现有密钥') : t('输入密钥')
    showKey.textContent = t('显示密钥')
    models.replaceChildren()
    if (provider)
      for (const model of provider.models.length ? provider.models : ['']) addModel(model)
    feedback.textContent = ''
    for (const [id, button] of providerButtons)
      button.setAttribute('aria-pressed', String(id === edited?.id))
    revealSelectedProvider()
    updateControls()
  }
  const fail = (error: unknown) => setAiResult(feedback, 'error', errorMessage(error))
  section.addEventListener('toggle', () => {
    if (!section.isConnected) return
    open = section.open
    revealSelectedProvider()
  })
  for (const input of [name, url, key]) input.addEventListener('input', updateControls)
  agents.addEventListener('change', updateControls)
  addButton.addEventListener('click', () => {
    open = true
    const defaultAgent = Object.hasOwn(compatibleAgents, settings.agent) ? settings.agent : 'codex'
    selectProvider({
      id: crypto.randomUUID(),
      name: '',
      agent: defaultAgent,
      agents: [defaultAgent],
      baseUrl: '',
      models: [],
    })
    name.focus({ preventScroll: true })
  })
  addModelButton.addEventListener('click', () => {
    addModel()?.focus()
    updateControls()
  })
  cancelButton.addEventListener('click', () =>
    selectProvider(
      savedProvider() ??
        settings.providers.find((provider) => provider.id === selectedId) ??
        settings.providers[0],
    ),
  )
  showKey.addEventListener('click', () => {
    key.type = key.type === 'password' ? 'text' : 'password'
    showKey.textContent = t(key.type === 'password' ? '显示密钥' : '隐藏密钥')
  })
  clearKey.addEventListener('click', async () => {
    const saved = savedProvider()
    if (!saved || busy) return
    busy = true
    updateControls()
    try {
      await aiApi.secret(saved.id, '')
      key.value = ''
      invalidateConnectionTests()
      setAiResult(feedback, 'success', t('密钥已清除'))
    } catch (error) {
      fail(error)
    } finally {
      busy = false
      updateControls()
    }
  })
  saveButton.addEventListener('click', async () => {
    const next = draft()
    if (!next || busy) return
    let base: URL
    try {
      base = new URL(next.baseUrl)
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password)
        throw new Error()
    } catch {
      setAiResult(feedback, 'error', t('供应商地址无效'))
      return
    }
    if (!Object.hasOwn(compatibleAgents, next.agent)) return
    const previous = savedProvider()
    const replacement = { ...next, name: next.name || base.hostname, baseUrl: base.href }
    const secret = key.value.trim()
    busy = true
    updateControls()
    try {
      if (secret) await aiApi.secret(next.id, secret)
      key.value = ''
      if (!panel.isConnected) {
        if (!previous && secret) await aiApi.secret(next.id, '').catch(() => {})
        return
      }
      selectedId = next.id
      open = true
      invalidateConnectionTests()
      const invalid =
        settings.provider === next.id &&
        (settings.agent !== next.agent || !next.models.includes(settings.model))
      const ok = await save({
        providers: previous
          ? settings.providers.map((provider) => (provider.id === next.id ? replacement : provider))
          : [...settings.providers, replacement],
        ...(invalid ? { provider: '', model: '', effort: '' } : {}),
      })
      if (!ok && !previous && secret) await aiApi.secret(next.id, '').catch(() => {})
      if (!ok) setAiResult(feedback, 'error', t('保存失败'))
    } catch (error) {
      fail(error)
    } finally {
      busy = false
      updateControls()
    }
  })
  deleteButton.addEventListener('click', async () => {
    const saved = savedProvider()
    if (!saved || busy) return
    busy = true
    updateControls()
    try {
      await aiApi.secret(saved.id, '')
      invalidateConnectionTests()
      selectedId = settings.providers.find((provider) => provider.id !== saved.id)?.id ?? ''
      open = true
      await save({
        providers: settings.providers.filter((provider) => provider.id !== saved.id),
        ...(settings.provider === saved.id ? { provider: '', model: '', effort: '' } : {}),
      })
    } catch (error) {
      fail(error)
    } finally {
      busy = false
      updateControls()
    }
  })
  const refreshCapabilities = async () => {
    const saved = savedProvider()
    if (!saved) return
    const candidates = saved.agents?.length ? saved.agents : [saved.agent]
    const supported: string[] = []
    const discoveredModels: string[] = []
    for (const agent of candidates) {
      try {
        const catalog = await aiApi.models({
          agent,
          provider: saved.id,
          model: '',
          effort: '',
        })
        supported.push(agent)
        discoveredModels.push(...catalog.map((model) => model.id).filter(Boolean))
      } catch {
        // A provider can pass the actual request test while model discovery is
        // unavailable on an older adapter. Keep that agent until it fails a
        // real request instead of removing a valid legacy configuration.
      }
    }
    if (!supported.length) return
    const models = [...new Set([...saved.models, ...discoveredModels])].slice(0, MAX_MODELS)
    const agent = supported.includes(saved.agent) ? saved.agent : supported[0]
    const changed =
      JSON.stringify(supported) !== JSON.stringify(candidates) ||
      JSON.stringify(models) !== JSON.stringify(saved.models) ||
      agent !== saved.agent
    if (!changed) return
    const replacement = { ...saved, agent, agents: supported, models }
    onNotice?.('success', t('供应商能力已更新'))
    const ok = await save({
      providers: settings.providers.map((provider) =>
        provider.id === saved.id ? replacement : provider,
      ),
      ...(settings.provider === saved.id && settings.agent !== agent
        ? {
            agent,
            provider: saved.id,
            model: models.includes(settings.model) ? settings.model : '',
          }
        : {}),
    })
    if (ok) edited = replacement
    else onNotice?.('error', t('保存失败'))
  }
  testButton.addEventListener(
    'click',
    () =>
      void runConnectionTest(testButton, testRoute(), refreshCapabilities, testProviderConfig()),
  )
  renderTabs()
  selectProvider(
    settings.providers.find((provider) => provider.id === selectedId) ??
      settings.providers.find((provider) => provider.id === settings.provider) ??
      settings.providers[0],
  )
  return (_agents: Set<string>) => updateControls()
}
