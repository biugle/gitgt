import { repositoryText } from './repository-copy'
import { translate, type Key } from './i18n'
import type { Locale } from './lib/settings'
function fileToolLabels(locale: Locale) {
  return {
    edit_file: translate(locale, '编辑文件'),
    manual_diff: translate(locale, '手动文本对比'),
  }
}
export function nativeMenuLabels(locale: Locale) {
  const t = (key: Key) => translate(locale, key)
  return {
    ...fileToolLabels(locale),
    file: repositoryText(locale, '文件'),
    repositories: t('主页'),
    manage_groups: repositoryText(locale, '分组管理'),
    open_repositories: repositoryText(locale, '打开仓库'),
    open_local: repositoryText(locale, '打开本地仓库'),
    clone: repositoryText(locale, '克隆仓库'),
    init: repositoryText(locale, '创建本地仓库'),
    scan: repositoryText(locale, '扫描目录'),
    new_group: repositoryText(locale, '新建分组'),
    close_tab: repositoryText(locale, '关闭标签'),
    view: repositoryText(locale, '查看'),
    help: repositoryText(locale, '帮助'),
    files: repositoryText(locale, '文件状态'),
    history: repositoryText(locale, '历史'),
    settings: t('设置'),
    restart: repositoryText(locale, '重启应用'),
    updates: t('检查更新'),
    about: t('关于'),
    quit: t('退出'),
    input: t('输入'),
    window: t('窗口'),
    hide: t('隐藏'),
    hide_others: t('隐藏其他'),
    undo: t('撤销'),
    redo: t('重做'),
    cut: t('剪切'),
    copy: t('复制'),
    paste: t('粘贴'),
    select_all: t('全选'),
    minimize: t('最小化'),
    fullscreen: t('全屏'),
    close: t('关闭'),
    new_window: repositoryText(locale, '新开空白窗口'),
    hide_app: repositoryText(locale, '隐藏软件'),
  }
}

export function dockMenuLabels(locale: Locale, menuBarEnabled: boolean) {
  const t = (key: Key) => translate(locale, key)
  const repository = (key: Parameters<typeof repositoryText>[1]) => repositoryText(locale, key)
  const tools = fileToolLabels(locale)
  return [
    repository('已打开'),
    repository('最近打开'),
    repository('新建窗口'),
    t('全屏'),
    repository('重启应用'),
    repository('没有最近仓库'),
    tools,
    menuBarEnabled
      ? {
          ...tools,
          show: t('显示 GitGT'),
          new_window: repository('新建窗口'),
          clone: repository('克隆仓库'),
          open_local: repository('打开本地仓库'),
          open_project: t('打开项目'),
          open_terminal: t('打开项目终端'),
          open_folder: repository('打开项目文件夹'),
          open_ai: t('打开项目 AI Agent'),
          settings: t('设置') + '…',
          restart: repository('重启应用'),
          fullscreen: t('全屏'),
          update: t('检查更新') + '…',
          quit: t('退出') + ' GitGT',
        }
      : undefined,
  ] as const
}
