import { repositoryText } from './repository-copy'
import { translate, type Key } from './i18n'
import type { Locale } from './lib/settings'
export function nativeMenuLabels(locale: Locale) {
  const t = (key: Key) => translate(locale, key)
  return {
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
