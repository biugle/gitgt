import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearWindowNotices, currentNotice, currentNoticeAction } from '../../shared/notice'
import * as clipboard from '../../lib/clipboard'
import { t } from '../git/i18n'
import { absoluteTime } from '../git/lib/format'
import { budget } from '../git/lib/memoryBudget'
import { historyRows, readHistory, type HistoryWindow } from './historyWindow'
import { mountHosted } from './index'
import type { HostedOptions, Pull, Query, RepositoryInfo, Results } from './model'

const request = vi.hoisted(() =>
  vi.fn<(op: keyof Results, query: Query, signal?: AbortSignal) => Promise<unknown>>(),
)
vi.mock('./api', () => ({ hosted: request, hostedError: (e: unknown) => String(e) }))
const id = 'a'.repeat(40),
  old = 'b'.repeat(40)
const info: RepositoryInfo = {
  id: '1',
  path: 'org/test',
  defaultBranch: 'main',
  web: 'https://github.com/org/test',
  https: 'https://github.com/org/test.git',
  ssh: 'git@github.com:org/test.git',
  writable: true,
}
const pull: Pull = {
  number: '5',
  title: 'Fix export',
  author: 'dev',
  state: 'open',
  web: info.web + '/pull/5',
  date: '2025-10-01',
  body: '<img src="https://bad.invalid">',
  source: 'fix',
  target: 'main',
  sha: id,
}
const refs = [
  { name: 'main', sha: old },
  { name: 'release', sha: id, protected: true },
  { name: 'fix', sha: id },
]
const page = {
  items: [
    { sha: id, parents: [old], author: 'dev', title: 'Fix export', date: '2025-10-02' },
    { sha: old, parents: [], author: 'dev', title: 'Start', date: '2025-10-01' },
  ],
  more: true,
}
const changes = {
  files: [{ path: 'file.txt', status: 'M', patch: '@@ -1 +1 @@\n-old\n+new\n' }],
  truncated: false,
}
const issue = {
  number: '2',
  title: 'Reported issue',
  comments: 0,
  author: 'tester',
  state: 'open',
  web: info.web + '/issues/2',
  date: '2025-10-01',
  body: '<script>alert(1)</script>',
}
const responses: Partial<Results> = {
  repo: info,
  history: page,
  commit: changes,
  branches: { items: refs.map((item) => ({ protected: false, ...item })), more: false },
  tags: { items: [{ name: 'v1', sha: id, protected: false }], more: false },
  pulls: { items: [pull], more: false },
  issues: { items: [{ ...issue, body: undefined }], more: false },
  pull,
  issue,
  changes,
  compare: changes,
  createPull: pull,
}
let host: HTMLElement
let mount: ReturnType<typeof mountHosted> | undefined
function button(name: string, within: ParentNode = host) {
  const found = [...within.querySelectorAll('button')].find(
    (item) =>
      item.textContent === name || item.title === name || item.getAttribute('aria-label') === name,
  )
  if (!found) throw new Error('Missing button ' + name)
  return found
}
const click = (name: string, within?: ParentNode) => act(async () => button(name, within).click())
const calls = () => request.mock.calls.map(([op]) => op)
async function open(provider: HostedOptions['account']['provider'] = 'github') {
  const onClone = vi.fn()
  await act(async () => {
    mount = mountHosted(host, {
      locale: 'en',
      repo: { id: info.id, path: info.path },
      account: { host: provider + '.com', provider, login: 'me' },
      onRepo: vi.fn(),
      onClone,
      onAuth: vi.fn(),
    })
  })
  return onClone
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  host = document.createElement('div')
  document.body.append(host)
  request.mockReset().mockImplementation(async (op) => responses[op] ?? null)
})
afterEach(async () => {
  await act(async () => mount?.dispose())
  mount = undefined
  host.remove()
  clearWindowNotices()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('pins subsequent pages, exports the context target without loading its diff and cancels ZIP', async () => {
  const clone = await open()
  expect(calls()).toEqual(['repo', 'history', 'commit'])
  expect(host.querySelectorAll('[data-git-sha]')).toHaveLength(2)
  expect(host.querySelector('[data-diff-side="new"]')?.textContent).toBe('new')
  await click(t('diff.view'))
  await click(t('diff.split'), document)
  expect(host.querySelectorAll('[data-diff-pane]')).toHaveLength(2)
  expect(host.textContent).not.toContain('Open local copy')
  await click('Clone locally')
  expect(clone).toHaveBeenCalledWith(info)
  const local = vi.fn()
  await act(async () => mount?.updateLocal(local))
  await click('Clone locally')
  expect(clone).toHaveBeenCalledTimes(2)
  expect(clone).toHaveBeenLastCalledWith(info)
  expect(local).not.toHaveBeenCalled()
  await click('Open local copy')
  expect(local).toHaveBeenCalledOnce()
  await act(async () => mount?.updateLocal())
  expect(host.textContent).not.toContain('Open local copy')
  await click('Clone locally')
  expect(clone).toHaveBeenCalledTimes(3)
  expect(local).toHaveBeenCalledOnce()
  expect(calls()).toHaveLength(3)
  await click(t('git.graph.more'))
  expect(request.mock.calls[3][1]).toMatchObject({ page: 2, ref: id })
  expect(host.textContent).not.toContain(t('导出源码 ZIP'))
  const previous = calls()
  await act(async () => {
    host
      .querySelectorAll('button.host-column')[1]
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
  })
  expect(calls()).toEqual(previous)
  expect(host.querySelector('button.host-column[aria-pressed="true"]')?.textContent).toContain(
    'Fix export',
  )
  request.mockImplementationOnce(
    (_o, _q, signal) =>
      new Promise((_, reject) => signal?.addEventListener('abort', () => reject('cancelled'))),
  )
  await click(t('导出源码 ZIP'), document)
  const task = request.mock.calls.at(-1)!
  expect(task[0]).toBe('zip')
  expect(task[1].sha).toBe(old)
  expect(currentNoticeAction()?.label).toBe(t('取消导出'))
  await act(async () => currentNoticeAction()?.run())
  expect(task[2]?.aborted).toBe(true)
  expect(currentNotice()?.kind).toBe('warning')
})
it.each(['github', 'gitlab', 'gitee', 'gitea'] as const)(
  'opens the %s footer address and copies the same complete web URL independently',
  async (provider) => {
    const write = vi.spyOn(clipboard, 'writeClipboard').mockResolvedValue(undefined)
    const web = 'https://' + provider + '.com/team/' + 'long-project-'.repeat(8) + 'repo'
    request.mockResolvedValueOnce({ ...info, web })
    await open(provider)
    const footer = host.querySelector('.host-work > footer')!
    const label = t('git.copyProjectPath')
    expect(button(web, footer).dataset.tip).toBe(web)
    expect(button(label, footer).dataset.tip).toBe(label)
    const before = calls()
    await click(label, footer)
    expect(write.mock.calls[0][0]).toBe(web)
    expect(currentNotice()?.kind).toBe('success')
    write.mockRejectedValueOnce(new Error('Clipboard unavailable'))
    await click(label, footer)
    expect(currentNotice()).toMatchObject({ kind: 'error', message: 'Clipboard unavailable' })
    expect(calls()).toEqual(before)
    await click(web, footer)
    expect(calls()).toEqual([...before, 'open'])
    expect(request.mock.calls.at(-1)?.[1].web).toBe(web)
    expect(write).toHaveBeenCalledTimes(2)
  },
)
it('drops the address controls and ignores late clipboard feedback when repository access expires', async () => {
  let finish!: () => void
  vi.spyOn(clipboard, 'writeClipboard').mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  await open()
  const footer = host.querySelector('.host-work > footer')!
  await click(t('git.copyProjectPath'), footer)
  request.mockRejectedValueOnce('auth')
  await click('Sync')
  expect(footer.querySelector('button')).toBeNull()
  expect(footer.textContent).not.toContain(info.web)
  await act(async () => finish())
  expect(currentNotice()?.kind).not.toBe('success')
})
it.each(['me', 'reviewer'])(
  'keeps public repository reads scoped and removes writes on a pull opened by %s',
  async (author) => {
    const parent = { id: '50', path: 'upstream/test' }
    request.mockImplementation(async (op) => {
      if (op === 'repo')
        return {
          ...info,
          parent,
          publicRead: true,
          writable: false,
          preferParentIssues: true,
          publicParentIssues: true,
        }
      if (op === 'pull') return { ...pull, author }
      return responses[op]
    })
    await open()
    expect(host.querySelector('.host-work > header')?.textContent).toContain('Public · Read only')
    expect(host.querySelectorAll('[data-git-sha]')).toHaveLength(2)
    await click(t('diff.view'))
    expect(document.body.textContent).not.toContain(t('diff.blame'))
    await click(t('diff.split'), document)
    await act(async () => {
      host
        .querySelector('button.host-column')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    expect(document.body.textContent).not.toContain(t('git.graph.branch'))
    expect(document.body.textContent).not.toContain(t('git.tags.add'))
    await click(t('导出源码 ZIP'), document)
    expect(calls().at(-1)).toBe('zip')
    for (const tab of [t('git.branches'), t('git.tags.title')]) {
      await click(tab)
      expect(host.querySelector('.host-ref')).toBeTruthy()
      expect(host.textContent).not.toContain(t('git.tags.add'))
      expect(host.textContent).not.toContain(t('git.createBranch'))
      expect(host.textContent).not.toContain(t('common.delete'))
      expect(
        [...host.querySelectorAll('.host-ref button')].map((b) => b.textContent),
      ).not.toContain(t('合并记录'))
    }
    await click('Issues')
    expect(host.textContent).toContain(issue.title)
    await click('Merge requests')
    await click('Changed files')
    expect(host.querySelector('[data-diff-side="new"]')).toBeTruthy()
    const labels = [...host.querySelectorAll('button')].map((item) => item.textContent)
    for (const write of ['New merge request', 'Approve', 'Comment', 'Close request', t('合并记录')])
      expect(labels).not.toContain(write)
    for (const [op, q] of request.mock.calls) {
      if (op === 'repo') expect(q.repo).toEqual({ id: info.id, path: info.path })
      else if (op === 'issues' || op === 'issue') {
        expect(q.repo).toEqual(parent)
        expect(q.publicIssues).toBe(true)
      } else expect(q.repo).toEqual({ id: info.id, path: info.path, publicRead: true })
    }
  },
)
it('rechecks account access on sync and never displays an old private graph in public mode', async () => {
  await open()
  expect(host.textContent).toContain(page.items[0].title)
  let finish!: (value: unknown) => void
  request
    .mockResolvedValueOnce({ ...info, publicRead: true, writable: false })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
  await click('Sync')
  expect(calls().at(-1)).toBe('history')
  expect(host.textContent).not.toContain(page.items[0].title)
  expect(request.mock.calls.at(-1)?.[1].repo?.publicRead).toBe(true)
  const pending = request.mock.calls.at(-1)?.[2]
  await click('Sync')
  expect(pending?.aborted).toBe(true)
  await act(async () =>
    finish({ items: [{ ...page.items[0], title: 'Old public result' }], more: false }),
  )
  expect(host.textContent).not.toContain('Old public result')
  expect(host.textContent).not.toContain('Public · Read only')
  expect(host.textContent).toContain(page.items[0].title)
  for (const [op, q] of request.mock.calls) {
    if (op === 'repo') expect(q.repo?.publicRead).toBeUndefined()
  }
  expect(request.mock.calls.at(-1)?.[1].repo?.publicRead).toBeUndefined()
  await click(t('git.branches'))
  expect(button(t('git.createBranch'))).toBeTruthy()
})
it('serializes the public read flag only for GitHub reads of the matching repository, never metadata refresh', async () => {
  const { hosted } = await vi.importActual<typeof import('./api')>('./api')
  const bridge = vi.spyOn(await import('../../lib/api'), 'nativeCall').mockResolvedValue(undefined)
  const repo = { id: info.id, path: info.path }
  const publicRepo = { ...repo, publicRead: true }
  const account = { provider: 'github' as const, host: 'github.com', login: 'me' }
  await hosted('history', { account, repo: publicRepo })
  await hosted('repo', { account, repo: publicRepo })
  await hosted('history', { account, repo })
  await hosted('history', { account: { ...account, provider: 'gitlab' }, repo: publicRepo })
  expect(bridge.mock.calls.map(([, args]) => (args?.request as Query).repo)).toEqual([
    publicRepo,
    repo,
    repo,
    repo,
  ])
})
it.each(['public', 'private', 'internal'] as const)(
  'renders %s repository metadata safely and copies each address in the dialog without a request',
  async (visibility) => {
    const write = vi.spyOn(clipboard, 'writeClipboard').mockResolvedValue(undefined)
    request.mockResolvedValueOnce({
      ...info,
      visibility,
      archived: true,
      writable: false,
      description: issue.body,
    })
    await open()
    const previous = calls()
    await click('Repository info')
    const dialog = host.querySelector('[role="dialog"]')!
    expect(dialog.textContent?.toLowerCase()).toContain(visibility)
    for (const value of ['Read only', 'Archived', '@me', info.path, info.defaultBranch, issue.body])
      expect(dialog.textContent).toContain(value)
    expect(dialog.querySelector('script')).toBeNull()
    for (const [name, address] of [
      ['Web', info.web],
      ['HTTPS', info.https],
      ['SSH', info.ssh],
    ]) {
      await click(t('git.graph.copyRef', { name }), dialog)
      expect(write.mock.calls.at(-1)?.[0]).toBe(address)
      expect(dialog.querySelector('header [data-notice-kind="success"]')).not.toBeNull()
      expect(currentNotice()?.kind).not.toBe('success')
    }
    await click(t('common.close'), dialog)
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(calls()).toEqual(previous)
  },
)
it.each(['branch', 'tag'])(
  'opens %s history for row export without an extra ZIP action on the reference',
  async (kind) => {
    await open()
    await click(t(kind === 'tag' ? 'git.tags.title' : 'git.branches'))
    expect(host.textContent).not.toContain(t('导出源码 ZIP'))
    await click(kind === 'tag' ? 'v1' : 'release')
    expect(request.mock.calls.at(-2)?.[1]).toMatchObject({ ref: kind === 'tag' ? id : 'release' })
    await act(async () => {
      host
        .querySelector('button.host-column')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    await click(t('导出源码 ZIP'), document)
    expect(calls().at(-1)).toBe('zip')
    expect(request.mock.calls.at(-1)?.[1].sha).toBe(id)
  },
)
it('aborts superseded reads and ignores late responses, including a tab unmount', async () => {
  await open()
  let finish!: (result: unknown) => void
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click(t('git.branches'))
  const signal = request.mock.calls.at(-1)?.[2]
  await click('Issues')
  expect(signal?.aborted).toBe(true)
  await act(async () => finish(responses.branches))
  expect(host.textContent).toContain(issue.body)
  expect(host.querySelector('script')).toBeNull()
  expect(host.querySelector('.host-ref')).toBeNull()
  expect(calls()).toEqual(['repo', 'history', 'commit', 'branches', 'issues', 'issue'])
  expect(host.querySelector('.host-ticket button')?.textContent).toBe(t('git.openRemote'))
  expect(host.querySelectorAll('.host-ticket button')).toHaveLength(1)
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await click('Sync')
  const sync = request.mock.calls.at(-1)?.[2]
  await act(async () => {
    mount?.dispose()
    mount = undefined
  })
  expect(sync?.aborted).toBe(true)
  await act(async () => finish(info))
  expect(host.childNodes).toHaveLength(0)
  expect(calls().at(-1)).toBe('repo')
})
it.each(['github', 'gitee', 'gitlab', 'gitea'] as const)(
  'guards default and protected branches and confirms the exact branch on %s',
  async (provider) => {
    await open(provider)
    await click(t('git.branches'))
    const remove = [...host.querySelectorAll<HTMLButtonElement>('.host-ref button')].filter(
      (b) => b.textContent === t('common.delete'),
    )
    expect(remove).toHaveLength(provider === 'gitee' ? 0 : 1)
    if (!remove.length) return
    await act(async () => remove[0].click())
    const dialog = host.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('fix')
    expect(dialog.textContent).toContain(id)
    expect(calls()).not.toContain('deleteBranch')
    await click(t('git.deleteBranch'), dialog)
    expect(request.mock.calls.find(([op]) => op === 'deleteBranch')?.[1]).toMatchObject({
      name: 'fix',
      sha: id,
      repo: { id: '1', path: 'org/test' },
    })
    expect(calls().slice(-2)).toEqual(['repo', 'branches'])
  },
)
it('loads review changes on demand and blocks a second merge when a reviewed head changes', async () => {
  await open()
  await click('Merge requests')
  expect(calls().slice(-2)).toEqual(['pulls', 'pull'])
  expect(host.querySelector('img')).toBeNull()
  await click('Changed files')
  expect(calls().at(-1)).toBe('changes')
  await click(t('合并记录'))
  const dialog = host.querySelector('[role="dialog"]')!
  request.mockRejectedValueOnce('stale').mockResolvedValueOnce({ ...pull, sha: old })
  await click(t('合并记录'), dialog.querySelector('footer')!)
  expect(request.mock.calls.find(([op]) => op === 'merge')?.[1]).toMatchObject({
    number: '5',
    sha: id,
    source: 'fix',
    target: 'main',
    strategy: 'merge',
  })
  expect(dialog.textContent).toContain(old)
  expect(dialog.textContent).toContain(id)
  expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('stale')
  expect(button(t('合并记录'), dialog.querySelector('footer')!).disabled).toBe(true)
})
it.each(['merge', 'review refresh', 'archive'] as const)(
  'clears inaccessible repository data when credentials expire during %s',
  async (during) => {
    await open()
    if (during === 'archive') {
      await act(async () => {
        host
          .querySelector('button.host-column')!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
      })
      request.mockRejectedValueOnce('credential')
      await click(t('导出源码 ZIP'), document)
    } else {
      await click('Merge requests')
      await click(t('合并记录'))
      if (during === 'review refresh') request.mockRejectedValueOnce('stale')
      request.mockRejectedValueOnce('auth')
      await click(t('合并记录'), host.querySelector('[role="dialog"] footer')!)
    }
    expect(host.querySelector('aside, [role="dialog"], .host-ticket, [data-git-sha]')).toBeNull()
    expect(host.textContent).not.toContain(info.web)
    expect(currentNoticeAction()).toBeUndefined()
    expect(host.textContent).toContain(during === 'archive' ? 'credential' : 'auth')
    await click(t('common.retry'))
    expect(host.textContent).toContain('Fix export')
    expect(calls().filter((op) => op === 'merge' || op === 'zip')).toHaveLength(1)
  },
)
it.each(['auth', 'denied', 'public'] as const)(
  'cancels a private ZIP when sync changes access to %s and ignores late completion',
  async (access) => {
    await open()
    await act(async () => {
      host
        .querySelector('button.host-column')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    let finish!: (value: boolean) => void
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await click(t('导出源码 ZIP'), document)
    const [op, , signal] = request.mock.calls.at(-1)!
    expect(op).toBe('zip')
    expect(signal?.aborted).toBe(false)
    if (access === 'public')
      request.mockResolvedValueOnce({ ...info, publicRead: true, writable: false })
    else request.mockRejectedValueOnce(access)
    await click('Sync')
    expect(signal?.aborted).toBe(true)
    expect(currentNoticeAction()).toBeUndefined()
    await act(async () => finish(true))
    expect(currentNotice()?.message).not.toBe(t('已导出源码 ZIP'))
    expect(!!host.querySelector('aside')).toBe(access === 'public')
  },
)
it('lets the user close a stale review and cancels only the outstanding read', async () => {
  await open()
  await click('Merge requests')
  await click(t('合并记录'))
  const dialog = host.querySelector('[role="dialog"]')!
  let reject!: (reason: string) => void
  request.mockRejectedValueOnce('stale').mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail
      }),
  )
  await click(t('合并记录'), dialog.querySelector('footer')!)
  const followUp = request.mock.calls.at(-1)!
  expect(followUp[0]).toBe('pull')
  expect(button(t('合并记录'), dialog.querySelector('footer')!).disabled).toBe(true)
  await click(t('common.close'), dialog)
  expect(followUp[2]?.aborted).toBe(true)
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  await act(async () => reject('auth'))
  expect(host.textContent).toContain('Fix export')
  expect(calls().filter((op) => op === 'merge')).toHaveLength(1)
})
it.each(['auth', 'credential'])(
  'clears previous content on lost authorization (%s)',
  async (cause) => {
    await open()
    request.mockRejectedValueOnce(cause)
    await click('Sync')
    expect(host.textContent).not.toContain('Fix export')
    expect(host.textContent).toContain(cause)
    expect(host.querySelector('aside')).toBeNull()
    expect(calls()).toEqual(['repo', 'history', 'commit', 'repo'])
  },
)
it('waits for the refreshed branch tip before choosing the next commit detail and keeps explicit selections', async () => {
  await open()
  await click(t('git.branches'))
  await click('fix')
  const head = 'c'.repeat(40)
  const changed = {
    ...page,
    items: [{ ...page.items[0], sha: head, title: 'New tip', parents: [id] }, ...page.items],
  }
  request.mockImplementation(async (op) => (op === 'history' ? changed : responses[op]))
  await click('Sync')
  expect(calls().slice(-3)).toEqual(['repo', 'history', 'commit'])
  expect(request.mock.calls.at(-2)?.[1]).toMatchObject({ ref: 'fix' })
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ sha: head })
  await act(async () => host.querySelectorAll<HTMLButtonElement>('button.host-column')[2].click())
  await click('Sync')
  expect(calls().slice(-3)).toEqual(['repo', 'history', 'commit'])
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ sha: old })
})
it('keeps merge and approval locked until updated files are reviewed after a Sync', async () => {
  await open()
  await click('Merge requests')
  request.mockImplementation(async (op) => (op === 'pull' ? { ...pull, sha: old } : responses[op]))
  await click('Sync')
  expect(button(t('合并记录')).disabled).toBe(true)
  expect(button('Approve').disabled).toBe(true)
  await click('Changed files')
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ number: '5', sha: old })
  await click('Reviewed new commits')
  expect(button(t('合并记录')).disabled).toBe(false)
  expect(button('Approve').disabled).toBe(false)
})
async function input(field: string, value: string) {
  const target = host.querySelector<HTMLInputElement>('input[aria-label="' + field + '"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
it.each(['branches', 'tags', 'issues', 'pulls'] as const)(
  'keeps %s paging available on an empty filtered page without extra lookups',
  async (op) => {
    const isRef = op === 'branches' || op === 'tags'
    request.mockImplementation(async (read, params) => {
      if (read !== op) return responses[read]
      const text = params.page === 2 ? 'page-two' : 'page-one'
      const item = isRef
        ? { name: text, sha: id }
        : { ...(op === 'issues' ? issue : pull), title: text }
      return { items: [item], more: params.page === 1 }
    })
    await open()
    const links = {
      branches: t('git.branches'),
      tags: t('git.tags.title'),
      issues: 'Issues',
      pulls: 'Merge requests',
    }
    await click(links[op])
    const first = calls()
    await input('Search this page', 'page-two')
    expect(calls()).toEqual(first)
    expect(host.textContent).not.toContain('page-one')
    const next = t('git.tracking.next')
    const previous = t('git.graph.previousPage')
    expect(button(previous).disabled).toBe(true)
    await click(next)
    expect(button(next).disabled).toBe(true)
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('2')
    expect(host.textContent).toContain('page-two')
    await click(previous)
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('1')
    expect(host.textContent).not.toContain('page-two')
    expect(request.mock.calls.filter(([read]) => read === op).map(([, q]) => q.page)).toEqual([
      1, 2, 1,
    ])
  },
)
it('creates from the exact context-clicked SHA and keeps the branch list lazy', async () => {
  await open()
  await act(async () => {
    host
      .querySelectorAll('button.host-column')[1]
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
  })
  await click(t('git.graph.branch'), document)
  await input(t('git.graph.branchName'), 'feature/restore')
  await click(t('git.createBranch'), host.querySelector('[role="dialog"] footer')!)
  expect(calls()).not.toContain('branches')
  expect(request.mock.calls.find(([op]) => op === 'createBranch')?.[1]).toMatchObject({
    name: 'feature/restore',
    sha: old,
  })
})
it('opens a matching existing request without a second write or duplicate reads', async () => {
  await open()
  await click(t('git.branches'))
  await click('Merge requests', host.querySelectorAll('.host-ref')[2])
  await input('Title', 'Review feature')
  await click('New merge request', host.querySelector('[role="dialog"] footer')!)
  expect(calls().slice(4)).toEqual(['createPull', 'repo', 'pulls', 'pull'])
  expect(request.mock.calls[4][1]).toMatchObject({
    source: 'fix',
    target: 'main',
    title: 'Review feature',
  })
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ number: '5' })
  expect(host.textContent).toContain('#5')
})

it.each([true, false])(
  'reuses only a complete open GitHub Issue list until sync (public %s)',
  async (publicRead) => {
    const own = { ...issue, author: 'ME', number: '4', title: 'Mine', body: 'Own description' }
    const filters: Query['filter'][] = []
    request.mockImplementation(async (op, params) => {
      if (op !== 'issues') return responses[op]
      filters.push(params.filter)
      if (params.filter === 'mine') throw 'denied'
      return { publicRead, items: [issue, own], more: false }
    })
    await open()
    await click('Issues')
    for (const name of ['Created by me', 'All open', 'Created by me']) {
      await click(name)
      const mine = name === 'Created by me'
      expect(host.querySelectorAll('.host-ticket-row')).toHaveLength(mine ? 1 : 2)
      expect(host.querySelector('.host-ticket')?.textContent).toContain(
        mine ? own.body : issue.body,
      )
      expect(host.textContent?.includes('Public')).toBe(publicRead)
      expect(filters).toEqual(['open'])
    }
    await click('Sync')
    expect(filters).toEqual(['open', 'mine'])
    expect(host.textContent).toContain('denied')
    expect(host.textContent).not.toContain(own.body)
    expect(host.querySelector('.host-ticket-row')).toBeNull()
  },
)

it.each(['github', 'gitlab', 'gitee', 'gitea'] as const)(
  'requests my Issues from %s when the first page is incomplete',
  async (provider) => {
    request.mockImplementation(async (op, params) => {
      if (op !== 'issues') return responses[op]
      if (params.filter === 'mine')
        return { items: [{ ...issue, author: 'me', title: 'Beyond page one' }], more: false }
      return { items: [issue], more: true }
    })
    await open(provider)
    await click('Issues')
    await click('Created by me')
    expect(host.textContent).toContain('Beyond page one')
    expect(host.textContent).not.toContain(issue.title)
  },
)

it('reads the selected Issue discussion even for an empty body, ignores late comments and skips zero counts', async () => {
  const rows = [
    { ...issue, number: '14', title: 'First', body: 'A real description', comments: 1 },
    { ...issue, number: '13', title: 'Second', body: '', comments: 2 },
    { ...issue, number: '6', title: 'Third', body: '', comments: 0 },
  ]
  let late!: (value: unknown) => void
  request.mockImplementation(async (op, params) => {
    if (op === 'issues') return { items: rows, more: false }
    if (op === 'issueComments') {
      if (params.number === '14')
        return new Promise((resolve) => {
          late = resolve
        })
      return {
        items: ['one', 'two'].map((id) => ({
          id,
          date: issue.date,
          author: 'alice',
          body: '<img>' + id,
        })),
        more: false,
      }
    }
    return responses[op]
  })
  await open()
  await click('Issues')
  expect(host.textContent).toContain('A real description')
  expect(calls().slice(-2)).toEqual(['issues', 'issueComments'])
  const signal = request.mock.calls.at(-1)![2]
  const select = async (i: number) =>
    act(async () => host.querySelectorAll<HTMLButtonElement>('.host-list button')[i].click())
  await select(1)
  expect(signal!.aborted).toBe(true)
  expect(request.mock.calls.at(-1)![1]).toMatchObject({ number: '13', page: 1 })
  await act(async () => late({ items: [{ id: '3', body: 'obsolete' }], more: false }))
  expect(host.textContent).not.toContain('obsolete')
  expect(host.textContent).toContain('<img>two')
  expect(host.querySelector('img')).toBeNull()
  const previous = calls()
  await select(2)
  expect(host.textContent).toContain('No description')
  expect(host.textContent).not.toContain('<img>two')
  expect(calls()).toEqual(previous)
  expect(calls()).not.toContain('issue')
})

it.each(['github', 'gitlab', 'gitee', 'gitea'] as const)(
  'shows one graph for distinct tips on %s and keeps All branches out of create dialogs',
  async (provider) => {
    const other = 'c'.repeat(40)
    const tip = { ...page.items[0], sha: other, title: 'Other branch', date: '2025-09-01' }
    request.mockImplementation(async (op, params) => {
      if (op === 'history' && params.ref === other)
        return { items: [tip, page.items[1]], more: false }
      if (op === 'branches')
        return {
          items: [
            { name: 'main', sha: id },
            { name: 'same', sha: id },
            { name: 'other', sha: other },
            { name: 'ancestor', sha: old },
          ],
          more: false,
        }
      return responses[op]
    })
    await open(provider)
    expect(calls()).not.toContain('branches')
    await click(t('git.graph.references'))
    await click(t('git.graph.all'), document)
    expect(
      request.mock.calls.filter(([op]) => op === 'history').map(([, params]) => params.ref),
    ).toEqual(['main', id, other])
    const titles = [...host.querySelectorAll('button.host-column')].map((el) => el.textContent)
    expect(titles).toHaveLength(3)
    expect(titles[2]).toContain('Start')
    expect(titles[1]).toContain('Other branch')
    expect(host.querySelectorAll('[data-git-sha]')).toHaveLength(3)
    expect(host.querySelector<HTMLElement>('.git-branch-badge')?.title).toBe('main\nsame')
    expect(host.textContent).not.toContain(t('git.graph.more'))
    await click(t('git.branches'))
    await click(t('git.createBranch'))
    const dialog = host.querySelector('[role=dialog]')!
    await act(async () =>
      dialog.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')!.click(),
    )
    expect(document.querySelector('[data-context-menu]')?.textContent).not.toContain(
      t('git.graph.all'),
    )
  },
)

it('loads one pinned next page at the scroll edge, keeps selection and supports retry after a failed append', async () => {
  await open()
  expect(host.textContent).toContain('1–2')
  const table = host.querySelector('.host-table')!.parentElement!
  Object.defineProperties(table, { scrollHeight: { value: 120 }, clientHeight: { value: 60 } })
  let fail!: (reason: string) => void
  request.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = reject
      }),
  )
  await act(async () => {
    table.scrollTop = 60
    table.dispatchEvent(new Event('scroll'))
    table.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 2 }))
  })
  expect(calls()).toEqual(['repo', 'history', 'commit', 'history'])
  await act(async () => fail('network'))
  expect(host.textContent).toContain('Fix export')
  request.mockResolvedValueOnce({
    items: [page.items[1], { ...page.items[1], sha: 'c'.repeat(40), title: 'Older' }],
    more: false,
  })
  await click(t('common.retry'))
  expect(host.querySelectorAll('button.host-column')).toHaveLength(3)
  expect(host.textContent).toContain('1–3')
  expect(host.querySelector('button.host-column[aria-pressed=true]')?.textContent).toContain(
    'Fix export',
  )
  expect(host.textContent).not.toContain(t('git.graph.more'))
  expect(calls().filter((op) => op === 'commit')).toHaveLength(1)
  for (const [, params] of request.mock.calls.slice(-2))
    expect(params).toMatchObject({ ref: id, page: 2 })
})

const historyButtons = () => [...host.querySelectorAll<HTMLButtonElement>('button.host-column')]
it.each(['MacIntel', 'Win32'])(
  'copies remote graph selections in displayed order on %s and keeps the selected SHA when reversing',
  async (platform) => {
    const mac = platform === 'MacIntel'
    const keys = { metaKey: mac, ctrlKey: !mac }
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
    const write = vi.spyOn(clipboard, 'writeClipboard').mockResolvedValue(undefined)
    await open()
    const last = historyButtons()[1]
    await act(async () => {
      last.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      last.dispatchEvent(new MouseEvent('click', { bubbles: true, ...keys }))
    })
    expect(document.activeElement).toBe(last)
    expect(historyButtons().map((el) => el.getAttribute('aria-pressed'))).toEqual(['true', 'true'])
    const before = calls()
    const expected = page.items.map((item) =>
      [item.title, item.sha, item.author, absoluteTime(Date.parse(item.date) / 1000)].join('\n'),
    )
    const copy = (target: Element, opts: KeyboardEventInit = {}) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'c',
          bubbles: true,
          cancelable: true,
          ...keys,
          ...opts,
        }),
      )
    expect(copy(last)).toBe(false)
    expect(write.mock.calls.at(-1)?.[0]).toBe(expected.join('\n\n'))
    expect(copy(last, { shiftKey: true })).toBe(true)
    expect(copy(host.querySelector('input')!)).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
    await click(t('git.graph.newest'))
    expect(historyButtons()[0]).toBe(last)
    const nodes = [...host.querySelectorAll<SVGCircleElement>('[data-git-sha]')]
    expect(nodes.map((node) => node.dataset.gitSha)).toEqual([old, id])
    expect(nodes.map((node) => node.dataset.gitLane)).toEqual(['0', '0'])
    const event = new Event('copy', { bubbles: true, cancelable: true })
    const setData = vi.fn()
    Object.defineProperty(event, 'clipboardData', { value: { setData } })
    expect(last.dispatchEvent(event)).toBe(false)
    expect(setData).toHaveBeenCalledWith('text/plain', expected.reverse().join('\n\n'))
    const order = button(t('git.graph.oldest')).parentElement!
    expect(order.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => {
      order.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    await click(t('git.graph.newest'), document)
    expect(historyButtons()[1]).toBe(last)
    expect(calls()).toEqual(before)
  },
)

it('copies only the context target without extra Git requests and labels a truncated message accurately', async () => {
  const write = vi.spyOn(clipboard, 'writeClipboard').mockResolvedValue(undefined)
  const message = 'Fix export\n\nDetailed explanation'
  request.mockImplementation(async (op) =>
    op === 'history'
      ? {
          ...page,
          items: [
            { ...page.items[0], message, email: 'dev@example.org' },
            { ...page.items[1], messageTruncated: true },
          ],
        }
      : responses[op],
  )
  await open()
  const before = calls()
  for (const [index, key, text] of [
    [0, 'git.graph.copyShownLabels', 'main'],
    [0, 'git.graph.copyMessage', message],
    [
      0,
      'git.graph.copy',
      [
        'Fix export',
        id,
        'dev <dev@example.org>',
        absoluteTime(Date.parse(page.items[0].date) / 1000),
      ].join('\n'),
    ],
    [1, 'git.graph.copySubject', 'Start'],
    [1, 'git.graph.copySha', old],
    [1, 'git.graph.copyCommitId', old.slice(0, 8)],
  ] as const) {
    await act(async () => {
      historyButtons()[index].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    })
    await click(t(key), document.querySelector('[data-context-menu]')!)
    expect(write.mock.calls.at(-1)?.[0]).toBe(text)
  }
  expect(calls()).toEqual(before)
})

it.each(['github', 'gitlab', 'gitee', 'gitea'] as const)(
  'uses the shared commit detail, resolves loaded parents and opens only missing parents on %s',
  async (provider) => {
    const write = vi.spyOn(clipboard, 'writeClipboard').mockResolvedValue(undefined)
    const web = 'https://' + provider + '.com/org/test'
    const missing = 'c'.repeat(40)
    const authorDate = '2025-09-30'
    const message = 'Fix export\n\n  keep indent'
    request.mockImplementation(async (op) => {
      if (op === 'repo') return { ...info, web }
      if (op !== 'history') return responses[op]
      return {
        ...page,
        items: [
          {
            ...page.items[0],
            parents: [old, missing],
            message,
            authorDate,
            email: 'dev@example.org',
            committer: 'bot',
            committerEmail: 'bot@example.org',
          },
          page.items[1],
        ],
      }
    })
    await open(provider)
    const attribution = host.querySelector('[data-commit-attribution]')!.textContent
    for (const text of [
      'dev <dev@example.org>',
      'bot <bot@example.org>',
      ...[authorDate, page.items[0].date].map((day) => absoluteTime(Date.parse(day) / 1000)),
    ])
      expect(attribution).toContain(text)
    const body = host.querySelector('[data-graph-labels] + pre')!
    expect(body.textContent).toBe('  keep indent')
    await act(async () => {
      body.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(write.mock.calls.at(-1)?.[0]).toBe(message)
    await click(t('git.graph.copyReferences'))
    expect(write.mock.calls.at(-1)?.[0]).toBe('main')
    await click(missing.slice(0, 8))
    expect(request.mock.calls.at(-1)?.slice(0, 2)).toMatchObject([
      'open',
      { web: web + (provider === 'gitlab' ? '/-/commit/' : '/commit/') + missing },
    ])
    await click(old.slice(0, 8))
    expect(historyButtons()[1].getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[data-graph-labels]')).toBeNull()
    expect(host.querySelector('[data-commit-attribution]')?.textContent).not.toContain('bot')
    expect(calls()).toEqual(['repo', 'history', 'commit', 'open', 'commit'])
  },
)

it('loads older commits at the upper edge in oldest-first mode without changing the selected commit', async () => {
  await open()
  await click(t('git.graph.newest'))
  const table = host.querySelector('.host-table')!.parentElement!
  // The selection was anchored at the bottom by reversing. Reach the upper edge first.
  table.scrollTop = 0
  const earlier = { ...page.items[1], sha: 'c'.repeat(40), title: 'Earlier' }
  request.mockResolvedValueOnce({ items: [earlier], more: false })
  await act(async () => {
    table.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -1 }))
  })
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ ref: id, page: 2 })
  expect(historyButtons()[0].textContent).toContain('Earlier')
  expect(historyButtons()[2].getAttribute('aria-pressed')).toBe('true')
  expect(calls().filter((op) => op === 'commit')).toHaveLength(1)
})

it('merges branch histories by committer date, retaining tied tips and delaying their shared parent', async () => {
  const shared = { ...page.items[1], date: '2025-12-01' }
  const replay = { ...page.items[0], sha: 'c'.repeat(40), authorDate: '2024-01-01' }
  const recent = { ...replay, sha: 'd'.repeat(40), date: '2025-10-03' }
  const tips = [page.items[0], replay, recent]
  request.mockImplementation(async (op, q) => {
    if (op === 'branches')
      return {
        items: tips.map((tip, i) => ({ sha: tip.sha, name: i ? 'topic-' + i : 'main' })),
        more: false,
      }
    if (op === 'history')
      return { items: [tips.find((tip) => tip.sha === q.ref), shared], more: false }
    throw new Error(op)
  })
  const state = await readHistory(
    {
      account: { provider: 'github', host: 'github.com', login: 'me' },
      version: 0,
      repo: info,
      denied: vi.fn(),
    },
    { name: '', sha: '', all: true },
    'main',
    new AbortController().signal,
  )
  expect(historyRows(state).map((item) => item.sha)).toEqual([recent.sha, id, replay.sha, old])
})

it.each([false, true])(
  'bounds resident pages and can scroll back over evicted rows, all=%s',
  async (all) => {
    const sha = (i: number) => i.toString(16).padStart(40, '0')
    const context = {
      account: { host: 'github.com', provider: 'github' as const, login: 'me' },
      version: 0,
      repo: info,
      denied: vi.fn(),
    }
    vi.spyOn(budget, 'gitGraphPage').mockReturnValue(100)
    const load = (previous?: HistoryWindow, back = false) =>
      readHistory(
        context,
        { name: all ? '' : 'main', sha: '', all },
        'main',
        new AbortController().signal,
        previous,
        back,
      )
    request.mockImplementation(async (op, q) => {
      if (op === 'branches') return { items: [{ name: 'main', sha: sha(1) }], more: false }
      const start = all ? parseInt(q.ref!, 16) : 1 + 50 * (q.page! - 1)
      const items = Array.from({ length: 50 }, (_, i) => ({
        ...page.items[0],
        sha: sha(start + i),
        parents: [sha(start + i + 1)],
      }))
      return { items, more: true }
    })
    let state = await load()
    for (let i = 0; i < 17; i++) {
      state = await load(state)
      const rows = historyRows(state)
      expect(rows.length).toBeLessThanOrEqual(300)
      expect(rows[0].sha).toBe(sha(state.offset + 1))
      expect(rows.at(-1)!.sha).toBe(sha((i + 2) * 50))
    }
    for (let i = 0; i < 12; i++) state = await load(state, true)
    expect(state.offset).toBe(0)
    expect(historyRows(state)[0].sha).toBe(sha(1))
    expect(state.more).toBe(true)
    expect(historyRows(await load(state))[0].sha).toBe(sha(51))
    expect(calls().filter((op) => op === 'branches')).toHaveLength(all ? 1 : 0)
  },
)
it('keeps branch reads bounded and resumes a failed batch without dropping its cursor', async () => {
  const context = {
    account: { host: 'github.com', provider: 'github' as const, login: 'me' },
    version: 0,
    repo: info,
    denied: vi.fn(),
  }
  const load = (previous?: HistoryWindow) =>
    readHistory(
      context,
      { name: '', sha: '', all: true },
      'main',
      new AbortController().signal,
      previous,
    )
  const tips = ['a', 'b', 'c', 'd', 'e'].map((c) => ({ name: c, sha: c.repeat(40) }))
  request.mockImplementation(async (op, q) => {
    if (op === 'branches')
      return {
        items: q.page === 1 ? tips : [{ name: 'main', sha: tips[0].sha }],
        more: q.page === 1,
      }
    return { items: [{ ...page.items[1], sha: q.ref }], more: false }
  })
  const first = await load()
  expect(calls()).toEqual(['branches', 'history', 'history', 'history'])
  request.mockRejectedValueOnce('network')
  await expect(load(first)).rejects.toBe('network')
  expect(first.walk?.seen.size).toBe(3)
  const second = await load(first)
  expect(second.more).toBe(true)
  const done = await load(second)
  expect(done.more).toBe(false)
  expect(done.head).toBe(tips[0].sha)
  expect(historyRows(done)).toHaveLength(5)
  expect(calls().at(-1)).toBe('branches')
})

it.each([true, false])(
  'keeps Fork Issues separate from local actions and resets even when the same number exists in both sources (parent default %s)',
  async (preferParentIssues) => {
    const parent = { id: '50', path: 'upstream/test' }
    const first = preferParentIssues ? parent : info
    const next = preferParentIssues ? info : parent
    let complete!: (result: unknown) => void
    request.mockImplementation(async (op, q) => {
      if (op === 'repo') return { ...info, parent, preferParentIssues, publicParentIssues: true }
      if (op === 'issues')
        return { items: [{ ...issue, body: q.repo!.path, comments: 1 }], more: false }
      if (op === 'issueComments') {
        if (q.repo?.id === first.id)
          return new Promise((resolve) => {
            complete = resolve
          })
        return {
          items: [{ id: '2', author: 'dev', date: issue.date, body: 'selected discussion' }],
          more: false,
        }
      }
      return responses[op]
    })
    await open()
    await click('Issues')
    expect(request.mock.calls.slice(-2).map(([, q]) => q.repo?.id)).toEqual([first.id, first.id])
    const before = request.mock.calls.at(-1)![2]
    await act(async () =>
      host.querySelector<HTMLButtonElement>('.git-picker[aria-label=Issues]')!.click(),
    )
    const option = [...document.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (item) => item.textContent?.includes(next.path),
    )!
    await act(async () => option.click())
    expect(before?.aborted).toBe(true)
    await act(async () =>
      complete({
        items: [{ id: '2', author: 'dev', date: issue.date, body: 'stale discussion' }],
        more: false,
      }),
    )
    for (const [op, q] of request.mock.calls) {
      expect(q.publicIssues).toBe(
        q.repo?.id === parent.id && ['issues', 'issueComments'].includes(op) ? true : undefined,
      )
    }
    expect(host.textContent).toContain('selected discussion')
    expect(host.textContent).not.toContain('stale discussion')
    expect(request.mock.calls.slice(-2).map(([, q]) => q.repo?.id)).toEqual([next.id, next.id])
    await click('Merge requests')
    expect(request.mock.calls.slice(-2).map(([op, q]) => [op, q.repo?.id])).toEqual([
      ['pulls', info.id],
      ['pull', info.id],
    ])
  },
)

it.each(['D', 'M', 'A', 'R'])(
  'reads attribution only on request and pins the correct side for %s',
  async (status) => {
    const path = 'dir/源 码.txt'
    const oldPath = 'dir/before.txt'
    const file = { path, oldPath, status, patch: changes.files[0].patch }
    request.mockImplementation(async (op) => {
      if (op === 'commit') return { ...changes, files: [file] }
      if (op === 'blame')
        return {
          truncated: false,
          lines: ['line'],
          ranges: [
            {
              startLine: 1,
              lineCount: 1,
              author: 'reviewer',
              date: issue.date,
              summary: 'source',
              email: 'dev@local',
              sha: old,
            },
          ],
        }
      return responses[op]
    })
    await open()
    await click(t('忽略空白差异'))
    expect(button(t('忽略空白差异')).getAttribute('aria-pressed')).toBe('true')
    expect(calls()).toEqual(['repo', 'history', 'commit'])
    await click(t('diff.view'))
    await click(t('diff.blame'), document)
    expect(calls().at(-1)).toBe('blame')
    expect(request.mock.calls.at(-1)?.[1]).toMatchObject(
      status === 'D' ? { path: oldPath, sha: old } : { path, sha: id },
    )
    const row = host.querySelector<HTMLButtonElement>('[data-blame-changed] button')!
    expect(row.title).toContain('reviewer')
    await act(async () => row.click())
    expect(request.mock.calls.filter(([op]) => op === 'commit').at(-1)?.[1].sha).toBe(old)
    expect(calls()).not.toContain('open')
  },
)

it('releases a formerly public issue, discussion and notice when access changes', async () => {
  let revoked = false
  request.mockImplementation(async (op) => {
    if (op === 'repo')
      return {
        ...info,
        parent: { id: '123', path: 'upstream/test' },
        preferParentIssues: true,
        publicParentIssues: true,
      }
    if (op === 'issues') {
      if (revoked) throw 'denied'
      return { publicRead: true, items: [{ ...issue, comments: 1 }], more: false }
    }
    if (op === 'issueComments')
      return {
        publicRead: true,
        items: [{ id: '23', author: 'dev', date: issue.date, body: 'prior comment' }],
        more: false,
      }
    return responses[op]
  })
  await open()
  await click('Issues')
  expect(host.textContent).toContain('prior comment')
  expect(host.textContent).toContain('Public')
  revoked = true
  await click('Sync')
  expect(host.textContent).toContain('denied')
  expect(host.textContent).not.toContain('prior comment')
  expect(host.textContent).not.toContain(issue.title)
  expect(host.querySelector('.host-ticket')).toBeNull()
  await click('Merge requests')
  expect(currentNotice()?.message).not.toBe('denied')
})

it('keeps Gitea history and PRs usable without requesting unsupported line attribution', async () => {
  await open('gitea')
  await click(t('diff.view'))
  expect(document.body.textContent).not.toContain(t('diff.blame'))
  await click(t('diff.split'), document)
  expect(host.querySelectorAll('[data-diff-pane]')).toHaveLength(2)
  await click('Merge requests')
  await click('Changed files')
  expect(calls().at(-1)).toBe('changes')
  expect(calls()).not.toContain('blame')
  await click(t('合并记录'))
  const dialog = host.querySelector('[role="dialog"]')!
  await click(t('合并记录'), dialog.querySelector('footer')!)
  expect(request.mock.calls.find(([op]) => op === 'merge')?.[1]).toMatchObject({
    account: { provider: 'gitea' },
    sha: id,
    strategy: 'merge',
  })
})
