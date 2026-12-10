import { expect, it, vi } from 'vitest'
import { titleMenu } from './title-menu'
import { translate } from './i18n'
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
    enabled: { 'git:flow': true, 'git:lfs': true, 'git:repair': true, 'git:recover': false },
    action,
    menu,
  })
  const items = menu.mock.calls[0][1]
  expect(items[0].label).toBe('New blank window')
  expect(items[0].separator).toBeUndefined()
  items.find((item: { label: string }) => item.label === translate('en', '全屏')).action()
  expect(action).toHaveBeenLastCalledWith('shell:fullscreen')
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
  const historyIndex = git.findIndex((item: { label: string }) => item.label === 'Command history')
  const configIndex = git.findIndex((item: { label: string }) => item.label === 'Configuration')
  expect(historyIndex).toBe(configIndex - 1)
  expect(git[historyIndex].emphasis).toBe('accent')
  git.find((item: { label: string }) => item.label === 'Git-flow').action()
  expect(action).toHaveBeenLastCalledWith('git:flow')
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
  expect(git.map((item: { label: string }) => item.label)).toContain('Undo last commit')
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
})
it('matches the native Git menu order, including conflict children and separators', () => {
  type Definition = { id: string; children?: Definition[] }
  const flatten = (items: Definition[]): string[] =>
    items.flatMap((item) => [item.id, ...flatten(item.children ?? [])]).filter(Boolean)
  const source = readFileSync('src-tauri/src/native_menu.rs', 'utf8')
  const git = source.slice(source.indexOf('    let git ='), source.indexOf('    let window ='))
  expect(flatten(order)).toEqual(
    [...git.matchAll(/"(git:[a-z-]+|shell:worktree)"/g)].map((match) => match[1]),
  )
})
