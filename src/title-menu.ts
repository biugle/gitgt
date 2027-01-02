import gitOrder from './shared/git-menu-order.json'
import { translate } from './i18n'
import { repositoryText } from './repository-copy'
import type { Locale } from './lib/settings'
import type { ShellMenuItem } from './shell-menu'
import type { MessageKey } from './features/git/i18n/types'

const destructiveGitActions = new Set(['git:reset', 'git:undo', 'git:abort'])
const gitMenuMessages: Record<string, MessageKey> = {
  commit: 'git.graph.commitLabel',
  pull: 'git.graph.pullLabel',
  push: 'git.graph.pushLabel',
  fetch: 'git.graph.fetchLabel',
  branch: 'git.graph.branchLabel',
  stash: 'git.graph.stashLabel',
  reset: 'git.resetAll',
  tag: 'git.graph.tagLabel',
  worktree: 'git.worktree',
  refresh: 'git.graph.refreshLabel',
  undo_commit: 'git.undoLastCommit',
  apply_stash: 'git.stash.previous',
  clear_stash: 'git.clearStash',
  clear_tags: 'git.clearTags',
  sync_tags: 'git.tags.sync',
  clear_branches: 'git.clearBranches',
  continue: 'git.menu.continue',
  skip: 'git.menu.skip',
  abort: 'git.menu.abort',
  conflicts: 'git.menu.conflicts',
  mark_resolved: 'git.markResolved',
  resolve_theirs: 'git.resolveAllIncoming',
  resolve_ours: 'git.resolveAllCurrent',
  resolve_both: 'git.resolveAllBoth',
  flow: 'Git-flow 向导',
  lfs: 'Git LFS',
  repair: 'git.repair.title',
  rescue: '找回旧提交',
  recover: 'git.rebase.recover',
  git_settings: 'git.settings.title',
  command_history: 'git.commandHistory.title',
}

export async function titleMenu(host: {
  locale: Locale
  name: string
  native: boolean
  git: boolean
  labels: Record<string, string>
  enabled: Record<string, boolean> | (() => Record<string, boolean>)
  action: (id: string) => void
  menu: (title: string, items: ShellMenuItem[]) => void
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(host.locale, key)
  let fallbackGitLabel: (key: string) => string = () => 'Git'
  if (
    host.git &&
    gitOrder.some(
      (definition) =>
        (!definition.separator && !host.labels[definition.key]) ||
        definition.children?.some((child) => !host.labels[child.key]),
    )
  ) {
    try {
      const gitI18n = await import('./features/git/i18n')
      await gitI18n.awaitCatalog(host.locale)
      fallbackGitLabel = (key: string) =>
        gitI18n.translateFor(host.locale, gitMenuMessages[key] ?? 'git.processing')
    } catch {
      // A readable generic label is preferable to exposing an internal translation key.
    }
  }
  const entry = (id: string, label: string, disabled = false, danger = false): ShellMenuItem => ({
    label,
    disabled,
    danger,
    action: () => host.action(id),
  })
  const enabled = () => (typeof host.enabled === 'function' ? host.enabled() : host.enabled)
  type Definition = { id: string; key: string; separator?: boolean; children?: Definition[] }
  const item = (definition: Definition): ShellMenuItem =>
    definition.separator
      ? { label: '', separator: true, action: () => {} }
      : {
          ...entry(
            definition.id,
            host.labels[definition.key] ?? fallbackGitLabel(definition.key),
            !enabled()[definition.id],
            definition.id.startsWith('git:clear-') || destructiveGitActions.has(definition.id),
          ),
          isEnabled: () => Boolean(enabled()[definition.id]),
          ...(definition.id === 'git:command-history' ? { emphasis: 'accent' as const } : {}),
          ...(definition.children ? { children: definition.children.map(item) } : {}),
        }
  const separator: ShellMenuItem = { label: '', separator: true, action: () => {} }
  host.menu(host.name, [
    entry('shell:new-window', repositoryText(host.locale, '新开空白窗口'), !host.native),
    separator,
    entry('shell:welcome', t('主页')),
    entry('shell:group-management', repositoryText(host.locale, '分组管理')),
    entry('shell:repositories', repositoryText(host.locale, '打开仓库')),
    entry('shell:open', repositoryText(host.locale, '打开本地仓库'), !host.native),
    entry('shell:clone', repositoryText(host.locale, '克隆仓库'), !host.native),
    entry('shell:scan', repositoryText(host.locale, '扫描目录'), !host.native),
    separator,
    entry('shell:edit-file', t('编辑文件'), !host.native),
    entry('shell:manual-diff', t('手动文本对比'), !host.native),
    ...(host.git
      ? [
          separator,
          {
            label: 'Git',
            action: () => {},
            children: gitOrder.map(item),
          },
        ]
      : []),
    separator,
    entry('shell:settings', t('设置')),
    entry('shell:update', t('检查更新'), !host.native),
    entry('shell:restart', repositoryText(host.locale, '重启应用'), !host.native),
    entry('shell:hide', repositoryText(host.locale, '隐藏软件'), !host.native),
    entry('shell:fullscreen', t('全屏'), !host.native && !document.fullscreenEnabled),
    separator,
    entry('shell:about', t('关于')),
    separator,
    entry(
      'shell:quit-application',
      repositoryText(host.locale, '完全退出应用'),
      !host.native,
      true,
    ),
  ])
}
