import { translate } from './i18n'
import { repositoryText } from './repository-copy'
import type { Locale } from './lib/settings'
import type { ShellMenuItem } from './shell-menu'
export function titleMenu(host: {
  locale: Locale
  name: string
  native: boolean
  git: boolean
  labels: Record<string, string>
  enabled: Record<string, boolean>
  action: (id: string) => void
  menu: (title: string, items: ShellMenuItem[]) => void
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(host.locale, key)
  const entry = (id: string, label: string, disabled = false, danger = false): ShellMenuItem => ({
    label,
    disabled,
    danger,
    action: () => host.action(id),
  })
  host.menu(host.name, [
    entry('shell:welcome', t('主页')),
    entry('shell:settings', t('设置')),
    entry('shell:restart', repositoryText(host.locale, '重启应用'), !host.native),
    entry('shell:open', repositoryText(host.locale, '打开本地仓库'), !host.native),
    entry('shell:clone', repositoryText(host.locale, '克隆仓库'), !host.native),
    ...(host.git
      ? [
          {
            label: 'Git',
            action: () => {},
            children: [
              ...[
                ['commit', 'commit'],
                ['pull', 'pull'],
                ['push', 'push'],
                ['fetch', 'fetch'],
                ['reset', 'reset'],
                ['undo', 'undo_commit'],
                ['apply-stash', 'apply_stash'],
                ['clear-stash', 'clear_stash'],
                ['clear-tags', 'clear_tags'],
                ['clear-branches', 'clear_branches'],
              ].map(([id, label]) =>
                entry(
                  `git:${id}`,
                  host.labels[label] ?? id,
                  !host.enabled[`git:${id}`],
                  id.startsWith('clear-') || id === 'reset',
                ),
              ),
            ],
          },
        ]
      : []),
    entry('shell:about', t('关于')),
  ])
}
