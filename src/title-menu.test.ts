import { expect, it, vi } from 'vitest'
import { titleMenu } from './title-menu'
import { translate } from './i18n'
import { nativeMenuLabels, dockMenuLabels } from './native-menu-labels'
import { repositoryText } from './repository-copy'
import order from './shared/git-menu-order.json'
import { readFileSync } from 'node:fs'
it('routes title tools through existing actions and places the new-window action first', async () => {
  const action = vi.fn()
  const menu = vi.fn()
  await titleMenu({
    locale: 'en',
    name: 'GitGT',
    native: true,
    git: true,
    labels: { flow: 'Git-flow', lfs: 'Git LFS', repair: 'Repair', recover: 'Restore tip' },
    enabled: {
      'git:flow': true,
      'git:lfs': true,
      'git:repair': true,
      'git:rescue': true,
      'git:recover': false,
      'git:sync-tags': true,
    },
    action,
    menu,
  })
  const items = menu.mock.calls[0][1]
  expect(items[0].label).toBe('New blank window')
  expect(items[0].separator).toBeUndefined()
  items.find((item: { label: string }) => item.label === translate('en', '全屏')).action()
  expect(action).toHaveBeenLastCalledWith('shell:fullscreen')
  const openRepositories = items.find(
    (item: { label: string }) => item.label === 'Open existing repository',
  )!
  expect(openRepositories.label).toBe('Open existing repository')
  openRepositories.action()
  expect(action).toHaveBeenLastCalledWith('shell:repositories')
  items.find((item: { label: string }) => item.label === 'Hide application').action()
  expect(action).toHaveBeenLastCalledWith('shell:hide')
  const quit = items.at(-1)
  expect(items.at(-2).separator).toBe(true)
  expect(quit.label).toBe(repositoryText('en', '完全退出应用'))
  expect(quit.danger).toBe(true)
  expect(quit.disabled).toBe(false)
  quit.action()
  expect(action).toHaveBeenLastCalledWith('shell:quit-application')
  const git = items.find((item: { label: string }) => item.label === 'Git').children
  expect(git[0].label).toBe('Refresh')
  expect(git[1].label).toBe('Commit')
  const stashIndex = git.findIndex((item: { label: string }) => item.label === 'Stash')
  expect(
    git.slice(stashIndex, stashIndex + 3).map((item: { label: string }) => item.label),
  ).toEqual(['Stash', 'Apply previous stash', 'Clear all stashes'])
  const previousCommitIndex = git.findIndex(
    (item: { label: string }) => item.label === 'Reset previous commit',
  )
  const resetIndex = git.findIndex((item: { label: string }) => item.label === 'Reset All')
  expect(git[previousCommitIndex + 1].label).toBe('Reset All')
  expect(previousCommitIndex).toBeLessThan(resetIndex)
  expect(git[resetIndex].danger).toBe(true)
  expect(git[previousCommitIndex].danger).toBe(true)
  expect(git[stashIndex + 2].danger).toBe(true)
  const historyIndex = git.findIndex((item: { label: string }) => item.label === 'Command history')
  const configIndex = git.findIndex((item: { label: string }) => item.label === 'Configuration')
  expect(historyIndex).toBe(configIndex - 1)
  expect(git[historyIndex].emphasis).toBe('accent')
  git.find((item: { label: string }) => item.label === 'Git-flow').action()
  expect(action).toHaveBeenLastCalledWith('git:flow')
  const syncTags = git.find((item: { label: string }) => item.label === 'Sync tags')
  expect(syncTags.disabled).toBe(false)
  syncTags.action()
  expect(action).toHaveBeenLastCalledWith('git:sync-tags')
  const rescue = git.find((item: { label: string }) => item.label === 'Recover a commit')
  expect(rescue.disabled).toBe(false)
  rescue.action()
  expect(action).toHaveBeenLastCalledWith('git:rescue')
  expect(git.find((item: { label: string }) => item.label === 'Restore tip').disabled).toBe(true)
})
it('uses localized safe labels when a Git view has not published menu strings yet', async () => {
  const menu = vi.fn()
  await titleMenu({
    locale: 'en',
    name: 'GitGT',
    native: true,
    git: true,
    labels: {},
    enabled: {},
    action: vi.fn(),
    menu,
  })
  const git = menu.mock.calls[0][1].find((item: { label: string }) => item.label === 'Git').children
  expect(git.map((item: { label: string }) => item.label)).not.toContain('undo_commit')
  expect(git.map((item: { label: string }) => item.label)).toContain('Reset previous commit')
  const allEnglishGitLabels = git.flatMap(
    (item: { label: string; children?: { label: string }[] }) => [item, ...(item.children ?? [])],
  )
  expect(allEnglishGitLabels.map((item: { label: string }) => item.label)).toContain(
    'Mark as resolved',
  )

  const chineseMenu = vi.fn()
  await titleMenu({
    locale: 'zh-CN',
    name: 'GitGT',
    native: true,
    git: true,
    labels: {},
    enabled: {},
    action: vi.fn(),
    menu: chineseMenu,
  })
  const chineseGit = chineseMenu.mock.calls[0][1].find(
    (item: { label: string }) => item.label === 'Git',
  ).children
  expect(chineseGit.map((item: { label: string }) => item.label)).toContain('提交')
  const allChineseGitLabels = chineseGit.flatMap(
    (item: { label: string; children?: { label: string }[] }) => [item, ...(item.children ?? [])],
  )
  expect(allChineseGitLabels.map((item: { label: string }) => item.label)).toContain('标记为已解决')
  expect(allChineseGitLabels.map((item: { label: string }) => item.label)).toContain(
    '重置上一次提交',
  )
})
it('offers localized file tools without a repository or an enabled macOS status menu', async () => {
  const menu = vi.fn()
  const action = vi.fn()
  await titleMenu({
    locale: 'en',
    name: 'GitGT',
    native: true,
    git: false,
    labels: {},
    enabled: {},
    action,
    menu,
  })
  const rows = menu.mock.calls[0][1]
  const views = nativeMenuLabels('en')
  const [, , , , , , dock, status] = dockMenuLabels('en', true)
  expect(dockMenuLabels('en', false)[6]).toEqual(dock)
  expect(dockMenuLabels('en', false)[7]).toBeUndefined()
  for (const [key, id] of [
    ['edit_file', 'shell:edit-file'],
    ['manual_diff', 'shell:manual-diff'],
  ] as const) {
    expect(dock[key]).toEqual(views[key])
    expect(status?.[key]).toEqual(views[key])
    const row = rows.find((item: { label: string }) => item.label === views[key])
    expect(row.disabled).toBe(false)
    row.action()
    expect(action).toHaveBeenLastCalledWith(id)
  }
})
it('matches the native Git menu order, including conflict children and separators', () => {
  type Definition = { id: string; separator?: boolean; children?: Definition[] }
  const flatten = (items: Definition[]): string[] =>
    items.flatMap((item) =>
      item.separator ? ['separator'] : [item.id, ...flatten(item.children ?? [])].filter(Boolean),
    )
  const source = readFileSync('src-tauri/src/native_menu.rs', 'utf8')
  const file = source.slice(source.indexOf('    let file ='), source.indexOf('    let input ='))
  expect(file).toContain('"shell:repositories"')
  const git = source.slice(source.indexOf('    let git ='), source.indexOf('    let window ='))
  const nativeItems = [
    ...git.matchAll(/&PredefinedMenuItem::separator\(app\)\?|"(git:[a-z-]+|shell:worktree)"/g),
  ].map((match) => (match[1] ? match[1] : 'separator'))
  expect(flatten(order)).toEqual(nativeItems)
  expect(source).not.toMatch(/IconMenuItem|command_history_icon/)
})
