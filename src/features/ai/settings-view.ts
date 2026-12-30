import { translate, type Key } from '../../i18n'
import type { Preferences } from '../../lib/settings'
import { native } from '../../lib/api'
import { icon } from '../../lib/icons'
import { aiMask, agentImages, monochromeAgent } from './icons'
import { h, row, repositoryLink } from '../../views/controls'
import { errorMessage, type AgentInfo, type AgentModel } from './api'
import { bindProviderSettings, renderProviderSettings } from './provider-settings'
import {
  invalidateConnectionTests,
  prepareConnectionTest,
  runConnectionTest,
  setAiResult,
} from './connection-test'
import { modelRevision } from './availability'
import {
  AI_PRESETS,
  AI_CONTEXT_DAYS,
  AI_ICONS,
  aiGradient,
  accessibleAiGradient,
  aiRoute,
  validAiColor,
  type AiPreferences,
} from './preferences'
import './ai.css'
import { bindTaskModels, renderTaskModels } from './task-settings'

import {
  discoverAgents,
  discoverModels,
  modelOptions,
  modelSelection,
  modelValue,
  effortLabel,
  effortOptions,
} from './models'
import { detectedAgents } from './availability'
import { playAiActivation } from './motion'

const chevron = `<span class="ai-disclosure-chevron">${icon('chevron', 12)}</span>`
const accentNames = {
  gold: '金粉',
  violet: '紫蓝',
  ocean: '海蓝',
  jade: '青玉',
  coral: '珊瑚橙',
} as const satisfies Record<keyof typeof AI_PRESETS, Key>
let aiSettingsNotice: { status: 'success' | 'error'; text: string } | null = null

let promptsOpen = false
function agentList(agents: AgentInfo[], t: (key: Key) => string) {
  const line = (agent: AgentInfo) => {
    const image = agentImages[agent.id]
    const logo = monochromeAgent(agent.id)
      ? `<span class="ai-agent-logo ai-agent-logo-mask" style="--agent-logo:${h(`url("${image}")`)}" aria-hidden="true"></span>`
      : `<img class="ai-agent-logo" src="${h(image)}" alt="">`
    const status = !agent.installed ? '未安装' : agent.supported ? '已安装' : '需要更新'
    return `<div class="ai-agent-line"><span>${logo}<span>${h(agent.name)} <small>${h(agent.version)}</small></span></span><span>${h(t(status))}</span></div>`
  }
  return agents
    .filter((agent) => agent.supported || agent.installed)
    .map(line)
    .join('')
}

export function renderAiSettings(preferences: Preferences) {
  const settings = preferences.ai
  const t = (key: Key) => translate(preferences.locale, key)
  const labelTransition = document.documentElement.dataset.aiLabelTransition ?? ''
  const background = getComputedStyle(document.documentElement).getPropertyValue('--c-panel').trim()
  const preview = accessibleAiGradient(
    settings,
    background,
    document.documentElement.dataset.scheme === 'dark',
    true,
  )
  const textColor = accessibleAiGradient(
    settings,
    background,
    document.documentElement.dataset.scheme === 'dark',
  )
  const labelGradient = textColor.startsWith('#')
    ? `linear-gradient(${textColor},${textColor})`
    : textColor
  const color = labelGradient.match(/#[\da-f]{6}/i)?.[0] ?? '#a32869'
  const toggle = (
    field: 'enabled' | 'aoraEnabled' | 'autoCommit' | 'statusBar' | 'assistantEnabled',
    label: Key,
  ) =>
    row(
      (field === 'enabled'
        ? `<span class="ai-enabled-label">${h(t(label))}</span><span class="ai-label-spark" aria-hidden="true">✦</span>`
        : h(t(label))) +
        (field === 'aoraEnabled' ? repositoryLink('aora') : '') +
        (field === 'enabled'
          ? `<span class="ai-setting-help" tabindex="0" role="img" aria-label="${h(t('AI 可用性提示'))}" data-tip="${h(t('AI 可用性提示'))}">${icon('help', 13)}</span>`
          : ''),
      `<button role="switch" type="button" class="switch" aria-label="${h(t(label))}" aria-checked="${settings[field]}" data-ai-switch="${field}" ${native ? '' : 'disabled'}><span></span></button>`,
    )
  const notice = aiSettingsNotice
    ? `<p data-ai-settings-feedback class="ai-settings-feedback" data-status="${aiSettingsNotice.status}" role="status">${h(aiSettingsNotice.text)}</p>`
    : '<p data-ai-settings-feedback class="ai-settings-feedback" role="status"></p>'
  return `<div class="ai-settings" data-ai-settings data-ai-enabled="${settings.enabled}" data-ai-transition="${h(labelTransition)}" style="--ai-gradient:${h(preview)};--ai-label-gradient:${h(labelGradient)};--ai-color:${color}">${notice}${toggle('enabled', 'AI 功能')}${toggle('aoraEnabled', '小美')}${
    settings.enabled
      ? `
    ${row(h(t('选择 Agent')), `<select data-ai-agent disabled aria-label="${h(t('选择 Agent'))}"><option value="">${h(t('选择 Agent'))}</option>${settings.agent ? `<option value="${h(settings.agent)}" selected>${h(settings.agent)}</option>` : ''}</select>`)}
    ${row(h(t('模型')), `<select data-ai-model disabled aria-label="${h(t('模型'))}"><option value="${h(modelValue(settings.provider, settings.model))}">${h(settings.model || t('默认'))}</option></select>`)}
    ${row(h(t('推理强度')), `<select data-ai-effort disabled aria-label="${h(t('推理强度'))}"><option value="">${h(t('默认'))}</option>${['low', 'medium', 'high', 'xhigh', 'max'].map((effort) => `<option value="${effort}" ${settings.effort === effort ? 'selected' : ''}>${h(effortLabel(preferences.locale, effort))}</option>`).join('')}</select>`)}
    ${renderTaskModels(t, chevron)}
    ${toggle('assistantEnabled', 'AI 操作助手')}
    ${row(h(t('上下文保留时间')), `<select data-ai-context-days aria-label="${h(t('上下文保留时间'))}">${AI_CONTEXT_DAYS.map((days) => `<option value="${days}" ${settings.contextDays === days ? 'selected' : ''}>${h(translate(preferences.locale, '保留天数', { days: String(days) }))}</option>`).join('')}</select>`)}
    ${toggle('autoCommit', '自动生成提示说明')}${toggle('statusBar', '在状态栏显示 AI Agent 入口')}
    ${row(
      h(t('AI 强调色')),
      `<div class="ai-swatches">${(Object.keys(AI_PRESETS) as (keyof typeof AI_PRESETS)[])
        .map((color) => {
          const label = h(t(accentNames[color]))
          return `<button type="button" data-ai-color="${color}" data-tip="${label}" aria-label="${label}" aria-pressed="${settings.color === color}" style="background:${aiGradient({ ...settings, color }, true)}"></button>`
        })
        .join(
          '',
        )}<button type="button" data-ai-color="custom" aria-pressed="${settings.color === 'custom'}" title="${h(t('自定义颜色'))}" aria-label="${h(t('自定义颜色'))}">+</button></div>`,
    )}
    ${settings.color === 'custom' ? row(h(t('自定义颜色')), `<input data-ai-custom-color class="text-input" maxlength="250" value="${h(settings.customColor)}" aria-label="${h(t('自定义颜色'))}">`) : ''}
    ${row(h(t('AI 图标')), `<div class="ai-swatches">${AI_ICONS.map((id) => `<button type="button" class="ai-icon-choice" data-ai-icon="${id}" aria-pressed="${settings.icon === id}" data-tip="${h(t(({ sparkles: '双星', star: '星星', robot: '机器人', wand: '魔法棒', brain: '大脑' } as const)[id]))}" aria-label="${h(t(({ sparkles: '双星', star: '星星', robot: '机器人', wand: '魔法棒', brain: '大脑' } as const)[id]))}"><span class="ai-glyph ai-icon-preview" style="--ai-mask:${h(aiMask(id))};--ai-preview:${h(preview)}"></span></button>`).join('')}</div>`)}
    <details class="ai-settings-detail" data-ai-prompts ${promptsOpen ? 'open' : ''}><summary>${chevron}${h(t('自定义提示词'))}</summary>${(['chat', 'commit', 'review', 'conflict'] as const).map((field, index) => `<label>${h(t((['发送消息', '生成提交说明', 'AI 总结', 'AI 处理'] as Key[])[index]))}<textarea data-ai-prompt="${field}" maxlength="4096" rows="3">${h(settings.prompts[field])}</textarea></label>`).join('')}</details>
    ${renderProviderSettings(t)}
    <div class="ai-row ai-test-row" data-ai-test-row><span data-ai-test-result data-ai-default-test-result role="status"></span><button type="button" class="button primary" data-ai-test disabled>${h(t('测试'))}</button></div>
    <div class="ai-settings-list"><div class="ai-row ai-agent-list-heading"><strong>${h(t('本地 Agent'))}</strong><button type="button" class="button primary ai-redetect" data-ai-redetect>${h(t('重新检测'))}</button></div><div data-ai-agent-list>${agentList(detectedAgents(), t)}</div></div>
  `
      : ''
  }</div>`
}

export function bindAiSettings(
  root: HTMLElement,
  preferences: Preferences,
  patch: (value: Partial<Preferences>) => Promise<boolean>,
  pendingAiEnable?: Promise<void>,
) {
  const panel = root.querySelector<HTMLElement>('[data-ai-settings]')
  if (!panel) return
  const prompts = panel.querySelector<HTMLDetailsElement>('[data-ai-prompts]')
  prompts?.addEventListener('toggle', () => {
    if (prompts.isConnected) promptsOpen = prompts.open
  })
  const settings = preferences.ai
  const t = (key: Key) => translate(preferences.locale, key)
  const save = (next: Partial<AiPreferences>) => patch({ ai: { ...settings, ...next } })
  const output = panel.querySelector<HTMLElement>('[data-ai-default-test-result]')
  const report = (error: unknown) => {
    setAiResult(output, 'error', errorMessage(error))
  }
  panel.querySelectorAll<HTMLButtonElement>('[data-ai-switch]').forEach((button) =>
    button.addEventListener('click', () => {
      const field = button.dataset.aiSwitch as
        'enabled' | 'aoraEnabled' | 'autoCommit' | 'statusBar' | 'assistantEnabled'
      const element = document.documentElement
      const transition = settings.enabled ? 'disable' : 'enable'
      if (field === 'enabled') element.dataset.aiLabelTransition = transition
      void save({ [field]: !settings[field] }).finally(() => {
        if (field === 'enabled' && element.dataset.aiLabelTransition === transition)
          delete element.dataset.aiLabelTransition
      })
    }),
  )
  if (!settings.enabled || !native) return
  const agentSelect = panel.querySelector<HTMLSelectElement>('[data-ai-agent]')!
  const modelSelect = panel.querySelector<HTMLSelectElement>('[data-ai-model]')!
  const effortSelect = panel.querySelector<HTMLSelectElement>('[data-ai-effort]')!
  const testButton = panel.querySelector<HTMLButtonElement>('[data-ai-test]')!
  const settingsFeedback = panel.querySelector<HTMLElement>('[data-ai-settings-feedback]')
  const setProviderAgents = bindProviderSettings(panel, settings, save, t, (status, text) => {
    aiSettingsNotice = { status, text }
    setAiResult(settingsFeedback, status, text)
  })
  const testRoute = aiRoute(settings)
  prepareConnectionTest(testButton, testRoute, false, t, 'default')
  let scan = 0
  const redetectButton = panel.querySelector<HTMLButtonElement>('[data-ai-redetect]')!
  const setDetecting = (value: boolean) => {
    redetectButton.disabled = value
    redetectButton.setAttribute('aria-busy', String(value))
    redetectButton.textContent = value ? `${t('检测中')}…` : t('重新检测')
  }
  const setOptions = (catalog: AgentModel[] = []) => {
    fillModels(settings, catalog, modelSelect, effortSelect, preferences.locale)
  }
  const updateTasks = bindTaskModels(panel, preferences, save, fillModels)
  const showAgents = (result: AgentInfo[]) => {
    const options = result
      .filter((agent) => agent.installed && agent.supported)
      .map((agent) => new Option(agent.name, agent.id, false, settings.agent === agent.id))
    agentSelect.replaceChildren(new Option(t('选择 Agent'), ''), ...options)
    agentSelect.disabled = !options.length
    const available = options.some((option) => option.value === settings.agent)
    modelSelect.disabled = !available
    effortSelect.disabled = !available
    updateTasks(result)
    setProviderAgents(new Set(options.map((option) => option.value)))
    if (available) playAiActivation()
    prepareConnectionTest(testButton, testRoute, available, t, 'default')
    panel.querySelector('[data-ai-agent-list]')!.innerHTML = agentList(result, t)
    return available
  }
  const renderAgents = async (force = false) => {
    if (redetectButton.disabled) return
    const current = ++scan
    setDetecting(true)
    setOptions()
    let result: AgentInfo[]
    try {
      if (pendingAiEnable) {
        await pendingAiEnable
        if (!panel.isConnected) return
        pendingAiEnable = undefined
        force = true
      }
      // The same route may now resolve to a different CLI or account.
      if (force) invalidateConnectionTests()
      result = await discoverAgents(force)
    } catch (error) {
      if (!panel.isConnected) return
      showAgents([])
      report(error)
      return
    } finally {
      setDetecting(false)
    }
    // A slow model catalog must not block a fresh scan or overwrite its results.
    if (!panel.isConnected || !showAgents(result)) return
    try {
      const catalog = await discoverModels(settings)
      if (panel.isConnected && current === scan) setOptions(catalog)
    } catch (error) {
      if (panel.isConnected && current === scan) report(error)
    }
  }
  void renderAgents()
  agentSelect.addEventListener(
    'change',
    () => void save({ agent: agentSelect.value, model: '', provider: '', effort: '' }),
  )
  modelSelect.addEventListener(
    'change',
    () => void save({ ...modelSelection(modelSelect.value), effort: '' }),
  )
  effortSelect.addEventListener('change', () => void save({ effort: effortSelect.value }))
  panel
    .querySelector<HTMLSelectElement>('[data-ai-context-days]')
    ?.addEventListener('change', (event) => {
      const days = Number((event.currentTarget as HTMLSelectElement).value)
      if (AI_CONTEXT_DAYS.includes(days)) void save({ contextDays: days })
    })
  redetectButton.addEventListener('click', () => void renderAgents(true))
  panel
    .querySelectorAll<HTMLButtonElement>('[data-ai-color]')
    .forEach((button) =>
      button.addEventListener(
        'click',
        () => void save({ color: button.dataset.aiColor as AiPreferences['color'] }),
      ),
    )
  panel
    .querySelectorAll<HTMLButtonElement>('[data-ai-icon]')
    .forEach((button) =>
      button.addEventListener(
        'click',
        () => void save({ icon: button.dataset.aiIcon as AiPreferences['icon'] }),
      ),
    )
  panel
    .querySelector<HTMLInputElement>('[data-ai-custom-color]')
    ?.addEventListener('change', (event) => {
      const input = event.currentTarget as HTMLInputElement
      if (!validAiColor(input.value.trim())) {
        input.setCustomValidity(t('颜色值无效'))
        input.reportValidity()
        return
      }
      input.setCustomValidity('')
      void save({ customColor: input.value.trim() })
    })
  panel
    .querySelectorAll<HTMLTextAreaElement>('[data-ai-prompt]')
    .forEach((input) =>
      input.addEventListener(
        'change',
        () =>
          void save({ prompts: { ...settings.prompts, [input.dataset.aiPrompt!]: input.value } }),
      ),
    )
  testButton.addEventListener('click', async () => {
    const before = modelRevision()
    await runConnectionTest(testButton, testRoute)
    if (before !== modelRevision() && panel.isConnected) void renderAgents()
  })
}

function fillModels(
  settings: AiPreferences,
  catalog: AgentModel[],
  modelSelect: HTMLSelectElement,
  effortSelect: HTMLSelectElement,
  locale: Preferences['locale'],
) {
  const t = (key: Key) => translate(locale, key)
  const groups = modelOptions(settings, catalog, locale)
  modelSelect.replaceChildren(
    ...groups.map((group) => {
      const element = document.createElement('optgroup')
      element.label = group.label
      for (const model of group.options) {
        const option = new Option(
          model.label || t('默认'),
          modelValue(model.provider, model.id),
          false,
          model.provider === settings.provider && model.id === settings.model,
        )
        element.append(option)
      }
      return element
    }),
  )
  const available = effortOptions(settings, catalog)
  effortSelect.replaceChildren(
    new Option(t('默认'), ''),
    ...Array.from(new Set([...available, ...(settings.effort ? [settings.effort] : [])])).map(
      (effort) =>
        new Option(effortLabel(locale, effort), effort, false, effort === settings.effort),
    ),
  )
}
