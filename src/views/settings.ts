import './settings.css'
import { bindAboutFiles } from '../configuration-runtime'
import { renderReleaseNotes } from '../shared/release-markdown'
import { DATE_FORMATS, formatTimestamp } from '../shared/date-format'
import { appearance as productAppearance } from '../../app.config.json'
import { icon } from '../lib/icons'
import { settingsUrl } from '../lib/config-transfer'
import { ERROR_LOG_FILE_NAME } from '../lib/error-log-api'
import { native, type AppInfo, type UpdateState } from '../lib/api'
import type { Preferences } from '../lib/settings'
import type { Section } from '../lib/navigation'
import type { Key } from '../i18n'
import { LOCALES } from '../shared/locale'
import { h, row, translator, checkbox, repositoryLink } from './controls'
import { THEME_OPTIONS, THEME_GROUPS } from '../theme/palettes'
import { repositoryText } from '../repository-copy'
import { THEME_LABELS } from './settings-labels'
import menuBarIcons from '../shared/menu-bar-icons.json'
import { aiMask } from '../features/ai/icons'
import { bindAiSettings, renderAiSettings } from '../features/ai/settings-view'
const menuBarAssets = import.meta.glob<string>('../../src-tauri/icons/menu-bar/*.png', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})
const SECTIONS: Record<Section, Key> = {
  appearance: '外观',
  general: '通用',
  ai: 'AI 功能',
  configuration: '配置',
  about: '关于',
}
type Context = {
  preferences: Preferences
  info: AppInfo
  section: Section
  loadFailed: boolean
  updateState: UpdateState
  updateVersion: string
  updateNotes: string
  updateDate?: string
  updateProgress: string
  transferBusy: boolean
  configurationUrl: string
}

function updatesView(context: Context) {
  const { info, updateState, updateVersion, updateProgress } = context
  const preferences = context.preferences,
    t = translator(preferences.locale)
  const label: string =
    updateState === 'checking'
      ? '正在检查更新'
      : updateState === 'downloading'
        ? '正在下载'
        : updateState === 'available'
          ? repositoryText(preferences.locale, '下载更新')
          : updateState === 'downloaded'
            ? repositoryText(preferences.locale, '安装更新')
            : '检查更新'
  const busy =
    updateState === 'checking' || updateState === 'downloading' || updateState === 'installing'
  const hint = !info.updatesReady
    ? t('更新未配置')
    : updateState === 'current'
      ? t('已是最新版本')
      : updateState === 'error'
        ? t('更新失败')
        : updateState === 'available'
          ? t('发现新版本', { version: updateVersion })
          : ''
  return `<div class="about-update-controls">${updateState === 'downloaded' ? `<button class="button primary" data-install-update>${h(label)}</button>` : `<button class="button secondary" data-update title="${h(hint)}" ${!info.updatesReady || busy ? 'disabled' : ''}>${icon('refresh', 15)}${h(updateState === 'available' ? label : t(label as Key, { progress: updateProgress }))}</button>`}${hint ? `<p class="update-state" ${updateState === 'error' ? 'role="alert"' : 'role="status"'}>${h(hint)}</p>` : ''}</div>`
}

export function renderSettings(context: Context): string {
  const { preferences: p, info, section, loadFailed } = context,
    t = translator(p.locale)
  let headingAction = ''
  const toggle = (
    key:
      | 'builtinTextEditor'
      | 'showFileEncoding'
      | 'reduceMotion'
      | 'checkUpdatesOnLaunch'
      | 'downloadUpdatesAutomatically'
      | 'fontItalic'
      | 'menuBarEnabled',
    label: Key,
    disabled = loadFailed,
  ) =>
    `<button class="switch" role="switch" aria-label="${h(t(label))}" aria-checked="${p[key]}" data-switch="${key}" ${disabled ? `disabled title="${h(t(loadFailed ? '读取失败' : '更新未配置'))}"` : ''}><span></span></button>`
  const select = (
    key: string,
    label: Key,
    value: string | number,
    choices: { value: string | number; label: string }[],
  ) =>
    `<select data-preference="${key}" aria-label="${h(t(label))}">${choices.map((choice) => `<option value="${h(String(choice.value))}" ${choice.value === value ? 'selected' : ''}>${h(choice.label)}</option>`).join('')}</select>`
  let content = ''
  const card = (title: string, body: string) =>
    `<section class="settings-card">${title ? `<h3>${title}</h3>` : ''}<div class="settings-card-body">${body}</div></section>`
  const stepper = (
    field: 'fontSize' | 'uiFontSize',
    label: Key,
    value: number,
    min: number,
    max: number,
  ) =>
    `<div class="font-stepper"><button type="button" data-stepper="${field}" data-delta="-1" aria-label="${h(t(label))} −" ${value <= min ? 'disabled' : ''}>${icon('minimize', 12)}</button><span>${value}</span><button type="button" data-stepper="${field}" data-delta="1" aria-label="${h(t(label))} +" ${value >= max ? 'disabled' : ''}>${icon('plus', 12)}</button></div>`
  const fontSelect = (field: string, label: Key, value: number) =>
    select(
      field,
      label,
      value,
      productAppearance.fontWeights.map((value) => ({ value, label: String(value) })),
    )
  const fontSwitch = (field: 'fontItalic' | 'uiFontItalic' | 'ligatures', label: Key) =>
    `<button class="switch" type="button" role="switch" aria-label="${h(t(label))}" aria-checked="${p[field]}" data-switch="${field}" ${loadFailed ? 'disabled' : ''}><span></span></button>`
  if (section === 'appearance') {
    const mode = Object.entries(THEME_LABELS)
      .map(
        ([value, label]) =>
          `<button class="choice-pill" data-theme-choice="${value}" aria-pressed="${p.appearance === value}">${p.appearance === value ? icon('check', 10) : ''}${icon(value === 'system' ? 'monitor' : value === 'light' ? 'sun' : 'moon', 12)}${h(t(label))}</button>`,
      )
      .join('')
    const labelFor = (id: string) => {
      const item = THEME_OPTIONS.find((p) => p.id === id)
      return item?.id === 'eyecare' ? t('护眼') : item?.label || id
    }
    content = card(
      h(t('外观模式')),
      row(h(t('外观模式')), `<div class="choice-group appearance-modes">${mode}</div>`),
    )
    const paletteGroups = THEME_GROUPS.map((group) => {
      const side = group.group === 'dark' ? 'dark' : 'light',
        selected = side === 'dark' ? p.themeDark : p.themeLight
      const heading: Key =
        group.group === 'dark' ? '深色配色' : group.group === 'eyecare' ? '护眼配色' : '浅色配色'
      return `<div class="palette-group"><p>${h(t(heading))}<span>${h(t(side === 'dark' ? '夜间主题' : '日间主题'))}</span></p><div>${group.ids
        .map((id) => {
          const item = THEME_OPTIONS.find((p) => p.id === id)!
          return `<button class="palette-choice" data-palette="${h(id)}" data-palette-side="${side}" aria-pressed="${id === selected}" title="${h(labelFor(id))}"><span class="palette-swatches">${item.swatches.map((color) => `<i style="background:${h(color)}"></i>`).join('')}</span>${h(labelFor(id))}</button>`
        })
        .join('')}</div></div>`
    }).join('')
    content += card(
      h(t('配色')),
      `<div class="palette-slots"><span>${h(t('日间主题'))}<b>${h(labelFor(p.themeLight))}</b></span><span>${h(t('夜间主题'))}<b>${h(labelFor(p.themeDark))}</b></span></div><div class="palette-groups">${paletteGroups}</div>`,
    )
    const families = [...productAppearance.fontFamilies]
      .sort((a, b) => Number(b.id === 'system') - Number(a.id === 'system'))
      .map(
        (font) =>
          `<button class="choice-pill" data-font-choice="${font.id}" aria-pressed="${p.fontFamily === font.id}">${h(font.id === 'system' ? t('系统字体') : font.label)}</button>`,
      )
      .join('')
    content += card(
      '',
      row(
        h(t('字体家族')),
        `<div class="choice-group font-choices">${families}</div>`,
        p.fontFamily === 'consolas'
          ? h(t('本地等宽字体说明'))
          : p.fontFamily === 'smiley-sans'
            ? h(t('原生斜体说明'))
            : '',
      ),
    )
    if (p.fontFamily === 'custom')
      content += card(
        '',
        row(
          h(t('本地字体名')),
          `<input class="text-input" data-custom-font maxlength="100" aria-label="${h(t('本地字体名'))}" value="${h(p.customFont)}">`,
          h(t('本地字体说明')),
        ),
      )
    content += card(
      h(t('差异字体')),
      row(h(t('字体大小')), stepper('fontSize', '差异字体大小', p.fontSize, 10, 24)) +
        row(h(t('字体粗细')), fontSelect('fontWeight', '差异字体粗细', p.fontWeight)) +
        row(h(t('斜体')), fontSwitch('fontItalic', '差异字体斜体')) +
        row(h(t('连字')), fontSwitch('ligatures', '连字')) +
        `<div class="font-preview-row"><div class="font-sample code-font-preview" aria-label="${h(t('差异字体预览'))}">${h(t('差异字体预览'))}</div></div>`,
    )
    content += card(
      h(t('界面字体')),
      row(h(t('字体大小')), stepper('uiFontSize', '界面字体大小', p.uiFontSize, 11, 16)) +
        row(h(t('字体粗细')), fontSelect('uiFontWeight', '界面字体粗细', p.uiFontWeight)) +
        row(h(t('斜体')), fontSwitch('uiFontItalic', '界面字体斜体')) +
        `<div class="font-preview-row"><div class="ui-font-preview" aria-label="${h(t('界面字体预览'))}">${h(t('界面字体预览'))}</div></div>`,
    )
    content += card('', row(h(t('减少动态效果')), toggle('reduceMotion', '减少动态效果')))
  } else if (section === 'ai') {
    content = renderAiSettings(p)
  } else if (section === 'general') {
    content = `<div class="settings-group">${row(h(t('语言')), `<select data-language aria-label="${h(t('语言'))}">${LOCALES.map((locale) => `<option value="${locale.id}" ${p.locale === locale.id ? 'selected' : ''}>${locale.label}</option>`).join('')}</select>`)}${row(h(t('日期格式')), `<select data-date-format aria-label="${h(t('日期格式'))}">${DATE_FORMATS.map((format) => `<option value="${format.id}" ${p.dateFormat === format.id ? 'selected' : ''}>${h(format.id === 'system' ? t('跟随系统') : format.label)}</option>`).join('')}</select>`)}${row(h(t('启动时检查更新')), toggle('checkUpdatesOnLaunch', '启动时检查更新', !info.updatesReady || loadFailed))}</div>`
    const editorTip = h(t('内置文本编辑器提示'))
    const editorTools =
      p.builtinTextEditor && native && !loadFailed
        ? ` <button class="button secondary" data-edit-file>${h(t('编辑文件'))}</button> <button class="button secondary" data-manual-compare>${h(t('文本对比'))}</button>`
        : ''
    content += card(
      '',
      row(
        `<span class="editor-tools">${h(t('内置文本编辑器'))}<span role="img" tabindex="0" aria-label="${editorTip}" data-tip="${editorTip}">${icon('help', 14)}</span>${editorTools}</span>`,
        toggle('builtinTextEditor', '内置文本编辑器'),
      ) +
        (p.builtinTextEditor
          ? row(h(t('显示文件编码')), toggle('showFileEncoding', '显示文件编码'))
          : ''),
    )
    if (native && info.platform === 'macos') {
      const selected = menuBarIcons.find(({ id }) => id === p.menuBarIcon)?.id ?? 'logo'
      const choices = menuBarIcons
        .map(({ id, label }) => {
          const name = label === 'GitGT' ? label : t(label as Key)
          const asset = menuBarAssets[`../../src-tauri/icons/menu-bar/${id}.png`]
          return `<button type="button" class="choice-pill menu-bar-icon-choice" data-menu-bar-icon="${h(id)}" aria-pressed="${selected === id}" aria-label="${h(name)}" title="${h(name)}" ${loadFailed ? 'disabled' : ''}><span aria-hidden="true" style="--menu-bar-icon:url('${h(asset)}')"></span></button>`
        })
        .join('')
      content += card(
        h(t('菜单栏图标')),
        row(h(t('显示菜单栏图标')), toggle('menuBarEnabled', '显示菜单栏图标')) +
          row(
            h(t('菜单栏图标')),
            `<div class="menu-bar-icon-grid" role="group" aria-label="${h(t('菜单栏图标'))}">${choices}</div>`,
          ),
      )
    }
  } else if (section === 'configuration') {
    headingAction = `<button class="text-button danger" data-reset>${h(t('恢复默认'))}</button>`
    const exportDisabled = context.transferBusy || loadFailed ? 'disabled' : ''
    const disabled = context.transferBusy ? 'disabled' : ''
    let urlValid = false
    try {
      settingsUrl(context.configurationUrl)
      urlValid = true
    } catch {
      /* Empty/unsupported URL stays disabled. */
    }
    content =
      card(
        h(t('配置迁移')),
        `${row(h(repositoryText(p.locale, '包含Git偏好')), `<label class="checkbox-label">${checkbox('exportGit', 'on', true, repositoryText(p.locale, '包含Git偏好'))}</label>`)}${row(h(t('导出配置')), `<button class="button secondary" data-export ${exportDisabled}>${h(t('导出配置'))}</button>`)}${row(h(t('导入配置')), `<button class="button secondary" data-import-file ${disabled}>${h(t('从文件导入'))}</button>`)}<form class="url-import" data-import-url><label for="settings-url">${h(t('从链接导入'))}</label><div><input id="settings-url" class="text-input" type="url" required maxlength="2048" ${disabled} value="${h(context.configurationUrl)}" placeholder="https://example.com/gitgt-config.json" aria-label="${h(t('配置链接'))}"><button class="button secondary" data-url-submit ${context.transferBusy || !urlValid ? 'disabled' : ''}>${h(t(context.transferBusy ? '正在读取' : '读取配置'))}</button></div></form>`,
      ) + ''
    content += card(
      h(t('自动备份')),
      row(
        h(t('自动备份')),
        `<button class="switch" role="switch" aria-label="${h(t('自动备份'))}" aria-checked="${p.configBackupEnabled}" data-backup-toggle ${disabled}><span></span></button>`,
      ) +
        row(
          h(t('备份文件夹')),
          `<div class="backup-folder"><span class="selectable" title="${h(p.configBackupFolder)}">${h(p.configBackupFolder || '—')}</span><button class="button secondary" data-backup-folder ${disabled}>${h(t('选择文件夹'))}</button></div>`,
        ) +
        row(
          h(t('备份间隔')),
          `<div class="choice-group">${(['daily', 'threeDays', 'weekly', 'monthly'] as const).map((value, index) => `<button class="choice-pill" data-preference-choice="configBackupInterval" data-value="${value}" aria-pressed="${p.configBackupInterval === value}" ${disabled}>${h(t((['每天', '每三天', '每周', '每月'] as const)[index]))}</button>`).join('')}</div>`,
        ) +
        row(
          h(t('备份方式')),
          `<div class="choice-group">${(['dated', 'overwrite'] as const).map((value) => `<button class="choice-pill" data-preference-choice="configBackupMode" data-value="${value}" aria-pressed="${p.configBackupMode === value}" ${disabled}>${h(t(value === 'dated' ? '独立文件' : '覆盖文件'))}</button>`).join('')}</div>`,
        ),
    )
  } else {
    const useEditor = native && !loadFailed && p.builtinTextEditor
    const eye = useEditor ? icon('eye', 16) : ''
    const logName = h(ERROR_LOG_FILE_NAME)
    const logLabel = h(t('查看错误日志')) + ' (' + logName + ')'
    const logHint = !native
      ? h(t('浏览器预览不支持查看日志'))
      : useEditor
        ? logLabel
        : h(t('显示错误日志所在位置'))
    headingAction = `<button type="button" class="text-button" data-view-error-log aria-label="${logLabel}" ${native ? '' : 'disabled'} data-tip="${logHint}">${useEditor ? eye + logName : logLabel}</button>`
    const path = h(info.preferencesPath || 'preferences.json')
    const hint = h(t(useEditor ? '查看设置文件' : '双击显示设置文件所在位置'))
    const pathAction = native
      ? `role="button" tabindex="0" aria-label="${hint} ${path}" data-tip="${hint}\n${path}"`
      : ''
    const preferencesPath = `<span class="selectable settings-path" data-preferences-path title="${path}" ${pathAction} ${useEditor ? 'data-use-editor' : ''}>${eye}${path}</span>`
    content = card(
      '',
      `<div class="about-brand"><span class="brand-icon">${icon('gitgt', 52)}</span><div><span class="muted">${h(t('版本'))}</span><h2>v${h(info.version)}</h2></div></div>${row(h(t('设置文件')), preferencesPath)}${row(h(t('项目仓库')), repositoryLink('project'))}${row(h(t('问题反馈')), repositoryLink('issues'))}`,
    )
    content += card(
      h(t('更新')),
      row(
        h(t('启动时检查更新')),
        toggle('checkUpdatesOnLaunch', '启动时检查更新', !info.updatesReady || loadFailed),
      ) +
        row(
          h(t('自动下载更新')),
          toggle('downloadUpdatesAutomatically', '自动下载更新', !info.updatesReady || loadFailed),
        ) +
        updatesView(context),
    )
    if (
      ['available', 'downloading', 'downloaded', 'installing'].includes(context.updateState) &&
      context.updateNotes
    ) {
      const date = formatTimestamp(Date.parse(context.updateDate ?? ''), p.locale, p.dateFormat)
      content += card(
        h(t('本次更新')),
        `<div class="release-notes"><div class="release-notes-meta"><strong>v${h(context.updateVersion)}</strong>${date ? `<time datetime="${h(context.updateDate ?? '')}" title="${h(date)}">${h(date)}</time>` : ''}</div><div class="release-content">${renderReleaseNotes(context.updateNotes)}</div></div>`,
      )
    }
  }
  return `<section class="settings-page"><nav class="settings-nav" aria-label="${h(t('设置'))}">${Object.entries(
    SECTIONS,
  )
    .map(
      ([value, label]) =>
        `<button data-section="${value}" aria-label="${h(t(label))}" aria-current="${section === value ? 'page' : 'false'}">${value === 'ai' ? `<span class="ai-glyph ai-icon-preview" style="--ai-mask:${h(aiMask(p.ai.icon))};--ai-icon-size:14px"></span>` : icon(value === 'appearance' ? 'sun' : value === 'general' ? 'settings' : value === 'configuration' ? 'folder' : 'info', 14)}<span>${h(t(label))}</span></button>`,
    )
    .join(
      '',
    )}</nav><div class="settings-scroll"><div class="settings-inner"><div class="settings-heading"><h1 tabindex="-1">${h(t(SECTIONS[section]))}</h1>${headingAction}</div><fieldset class="settings-content" aria-label="${h(t(SECTIONS[section]))}" ${loadFailed && section !== 'configuration' ? 'disabled' : ''}>${content}</fieldset></div></div></section>`
}

/** Bind only after the Settings surface is loaded. Controls are replaced by each render. */
export function bindAppearanceControls(
  root: HTMLElement,
  preferences: Preferences,
  patch: (value: Partial<Preferences>) => Promise<boolean>,
  pendingAiEnable?: Promise<void>,
  signal?: AbortSignal,
) {
  bindAboutFiles(root, signal)
  bindAiSettings(root, preferences, patch, pendingAiEnable)
  root.querySelectorAll<HTMLElement>('[data-theme-choice]').forEach((button) =>
    button.addEventListener('click', () => {
      void patch({ theme: button.dataset.themeChoice as Preferences['theme'] })
    }),
  )
  root.querySelectorAll<HTMLElement>('[data-switch]').forEach((button) =>
    button.addEventListener('click', () => {
      if (!button.hasAttribute('disabled'))
        void patch({ [button.dataset.switch!]: !preferences[button.dataset.switch!] })
    }),
  )
  root
    .querySelectorAll<HTMLButtonElement>('[data-menu-bar-icon]')
    .forEach((button) =>
      button.addEventListener(
        'click',
        () => void patch({ menuBarIcon: button.dataset.menuBarIcon! }),
      ),
    )
  root
    .querySelector<HTMLSelectElement>('[data-date-format]')
    ?.addEventListener('change', (event) => {
      void patch({ dateFormat: (event.target as HTMLSelectElement).value })
    })
  root.querySelector<HTMLSelectElement>('[data-language]')?.addEventListener('change', (event) => {
    void patch({ locale: (event.target as HTMLSelectElement).value as Preferences['locale'] })
  })
  root.querySelectorAll<HTMLSelectElement>('[data-preference]').forEach((select) =>
    select.addEventListener('change', () => {
      const key = select.dataset.preference!
      void patch({
        [key]: ['fontSize', 'fontWeight', 'uiFontSize', 'uiFontWeight'].includes(key)
          ? Number(select.value)
          : select.value,
      })
    }),
  )
  root
    .querySelectorAll<HTMLElement>('[data-font-choice]')
    .forEach((button) =>
      button.addEventListener(
        'click',
        () => void patch({ fontFamily: button.dataset.fontChoice! }),
      ),
    )
  root.querySelectorAll<HTMLElement>('[data-palette]').forEach((button) =>
    button.addEventListener(
      'click',
      () =>
        void patch({
          [button.dataset.paletteSide === 'dark' ? 'themeDark' : 'themeLight']:
            button.dataset.palette!,
          appearance: button.dataset.paletteSide === 'dark' ? 'dark' : 'light',
        }),
    ),
  )
  root.querySelectorAll<HTMLElement>('[data-stepper]').forEach((button) =>
    button.addEventListener('click', () => {
      const field = button.dataset.stepper as 'fontSize' | 'uiFontSize',
        delta = Number(button.dataset.delta),
        min = field === 'fontSize' ? 10 : 11,
        max = field === 'fontSize' ? 24 : 16
      void patch({ [field]: Math.max(min, Math.min(max, preferences[field] + delta)) })
    }),
  )
  root
    .querySelector<HTMLInputElement>('[data-custom-font]')
    ?.addEventListener('change', (event) => {
      void patch({ customFont: (event.target as HTMLInputElement).value })
    })
}

export { createConfigurationTransfer } from '../configuration-transfer'
