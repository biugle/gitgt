import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { api, type GitCleanupPreview } from '../lib/ipc'
import { applyLocale } from '../i18n'
import { useGit } from '../store/git'
import * as git from '../store/git'
import { useUi } from '../store/ui'
import GitCleanupDialog from './GitCleanupDialog'

it('states that the full cleanup count exceeds the bounded name preview', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initial = useGit.getState()
  useGit.setState({ busy: null })
  const preview: GitCleanupPreview = {
    kind: 'tags',
    count: 1963,
    names: Array.from({ length: 100 }, (_, index) => `tag-${index.toString().padStart(3, '0')}`),
    omittedNames: Array.from({ length: 1863 }, (_, index) => `omitted-${index}`),
    protected: [],
    unmerged: 0,
    force: false,
    fingerprint: 'preview-test',
  }
  const request = vi.spyOn(api, 'gitCleanupPreview').mockResolvedValue(preview)
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitCleanupDialog root="/cleanup-preview-test" kind="tags" onClose={() => {}} />,
      ),
    )
    await act(async () => vi.waitFor(() => expect(request).toHaveBeenCalledOnce()))
    await act(async () =>
      vi.waitFor(() => expect(host.querySelector('[data-cleanup-preview]')).not.toBeNull()),
    )

    const note = host.querySelector<HTMLElement>('[data-cleanup-preview]')!
    expect(note.textContent).toContain('first 100 names')
    expect(note.textContent).toContain('all 1963 candidates')
    expect(host.querySelectorAll('[role="listitem"]')).toHaveLength(100)
    const omitted = host.querySelector<HTMLElement>('[data-tip-omitted="true"]')!
    expect(omitted.textContent).toBe('+ 1863 more')
    expect(omitted.dataset.tip?.split('\n')).toHaveLength(1863)
    expect(omitted.dataset.tip?.split('\n')[0]).toBe('omitted-0')
    expect(omitted.dataset.tip?.split('\n').at(-1)).toBe('omitted-1862')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useGit.setState(initial, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('protects occupied tips, gates unmerged selections on force and reconfirms remote targets', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const row = {
    tip: 'b'.repeat(40),
    date: '2027-01-01',
    upstream: 'origin/feature',
    ahead: 0,
    behind: 0,
    gone: false,
    merged: true,
    protected: false,
  }
  const close = vi.fn()
  const branches = [
    { ...row, name: 'main', protected: true, merged: false },
    { ...row, name: 'ahead', merged: false, behind: 3, remote: 'origin/topic' },
    { ...row, name: 'done', ahead: 2, remote: 'origin/done' },
    { ...row, name: 'keep', ahead: 2, behind: 4 },
  ]
  const initial: GitCleanupPreview = {
    kind: 'branches',
    names: ['done', 'keep'],
    count: 2,
    unmerged: 1,
    protected: ['main'],
    force: false,
    mergeBase: 'main',
    fingerprint: 'before',
    omittedNames: [],
    branches,
  }
  vi.spyOn(api, 'gitCleanupPreview')
    .mockResolvedValueOnce(initial)
    .mockResolvedValue({
      ...initial,
      baseRef: 'refs/heads/ahead',
      names: [],
      count: 0,
      branches: branches.map((row) => ({ ...row, merged: false })),
    })
  vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
  vi.spyOn(git, 'branchMutation').mockImplementation(async (_, __, run) => {
    await run()
    return true
  })
  const execute = vi.spyOn(api, 'gitCleanupExecute').mockResolvedValue(undefined)
  const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(false)
  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<GitCleanupDialog root="/fixture" kind="organize" onClose={close} />),
    )
    const dialog = host.querySelector('[role=dialog]')!
    const press = () => new MouseEvent('mousedown', { bubbles: true })
    dialog.dispatchEvent(press())
    expect(close).not.toHaveBeenCalled()
    dialog.parentElement!.dispatchEvent(press())
    expect(close).toHaveBeenCalledOnce()
    const [all, ...boxes] = host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')
    expect(host.textContent).toContain('main')
    expect(host.textContent).toContain('Behind 3')
    expect(host.textContent).toContain('Ahead 2')
    expect(host.textContent).toContain('Ahead 2 · Behind 4')
    expect(host.textContent).toContain('In sync')
    expect(host.textContent).not.toContain('origin/feature <')
    expect(boxes.map((box) => box.disabled)).toEqual([true, false, false, false, true])
    const [force, submit] = host.querySelectorAll<HTMLButtonElement>('footer button')
    expect(force.className).toContain('git-button-danger')
    const sync = boxes[4]
    expect(sync.checked).toBe(false)
    await act(async () => boxes[1].click())
    expect(force.disabled).toBe(false)
    expect(submit.disabled).toBe(true)
    await act(async () => sync.click())
    expect(sync.checked).toBe(false)
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ details: ['origin/topic'], danger: true }),
    )
    confirm.mockResolvedValueOnce(true)
    await act(async () => sync.click())
    expect(sync.checked).toBe(true)
    await act(async () => force.click())
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: ['ahead', { label: 'Remote branch · origin/topic', tone: 'remote' }],
        danger: true,
        title: 'Force delete branch',
      }),
    )
    expect(execute).not.toHaveBeenCalled()
    await act(async () => boxes[1].click())
    expect(sync.checked).toBe(false)
    expect(submit.disabled).toBe(true)
    await act(async () => boxes[2].click())
    await act(async () => submit.click())
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ details: ['done'], danger: true }),
    )
    expect(all.indeterminate).toBe(true)
    const filter = async (text: string) => {
      const button = [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
        (b) => b.textContent === text,
      )!
      await act(async () => button.click())
    }
    await filter('Retained branches')
    expect(all.disabled).toBe(true)
    await filter('Unmerged')
    expect(all.checked).toBe(false)
    await act(async () => all.click())
    expect(all.checked).toBe(true)
    expect(force.textContent).toContain('(2)')
    expect(submit.textContent).toContain('(1)')
    expect(submit.disabled).toBe(false)
    await filter('All')
    expect(all.indeterminate).toBe(true)
    await act(async () => all.click())
    expect(all.checked).toBe(true)
    expect(boxes[0].checked).toBe(false)
    expect(submit.textContent).toContain('(2)')
    expect(force.textContent).toContain('(3)')
    confirm.mockResolvedValueOnce(true)
    await act(async () => sync.click())
    await act(async () => submit.click())
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: ['done', 'keep', { label: 'Remote branch · origin/done', tone: 'remote' }],
      }),
    )
    await act(async () => force.click())
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        details: [
          'ahead',
          'done',
          'keep',
          { label: 'Remote branch · origin/topic', tone: 'remote' },
          { label: 'Remote branch · origin/done', tone: 'remote' },
        ],
      }),
    )
    await act(async () => all.click())
    expect(sync.checked).toBe(false)
    expect(force.disabled).toBe(true)
    expect(submit.disabled).toBe(true)
    const search = host.querySelector<HTMLInputElement>('input[type=search]')!
    const find = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          search,
          value,
        )
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await find('missing')
    expect(all.disabled).toBe(true)
    await find('dOnE')
    await act(async () => all.click())
    expect(submit.textContent).toContain('(1)')
    expect(force.disabled).toBe(true)
    await find('')
    expect(all.indeterminate).toBe(true)
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup]')!
    await act(async () => trigger.click())
    const item = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role=menu] button'),
    ).find((item) => item.textContent?.includes('ahead'))!
    await act(async () => item.click())
    expect(api.gitCleanupPreview).toHaveBeenLastCalledWith(
      '/fixture',
      'branches',
      false,
      expect.any(String),
      true,
      'refs/heads/ahead',
    )
    expect(host.querySelector<HTMLButtonElement>('footer button')!.disabled).toBe(true)
    expect(host.querySelectorAll('input[type=checkbox]:enabled')).toHaveLength(4)
    expect(host.querySelector('button[aria-haspopup]')?.textContent).toContain('ahead')
    await act(async () => host.querySelector<HTMLInputElement>('input[aria-label="done"]')!.click())
    expect(force.disabled).toBe(false)
    expect(submit.disabled).toBe(true)
    confirm.mockResolvedValueOnce(true)
    await act(async () => force.click())
    expect(execute).toHaveBeenCalledWith(
      '/fixture',
      expect.objectContaining({
        selected: ['done'],
        force: true,
        deleteRemote: false,
        baseRef: 'refs/heads/ahead',
      }),
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it.each([false, true])(
  'executes the reviewed filtered set beyond the first 100 rows (force=%s)',
  async (force) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    applyLocale('en')
    const branches = Array.from({ length: 104 }, (_, i) => ({
      name: i === 103 ? 'hidden' : 'topic/' + i,
      tip: 'c'.repeat(40),
      date: '2027-01-01',
      upstream: '',
      ahead: 0,
      behind: 0,
      gone: false,
      protected: i === 0,
      merged: i % 2 === 0,
      remote: i === 1 ? 'origin/one' : null,
    }))
    vi.spyOn(api, 'gitCleanupPreview').mockResolvedValue({
      kind: 'branches',
      count: 51,
      names: [],
      omittedNames: [],
      protected: ['topic/0'],
      force: false,
      unmerged: 52,
      fingerprint: 'scoped',
      branches,
    })
    vi.spyOn(api, 'gitCancelRead').mockResolvedValue(undefined)
    const confirm = vi.spyOn(useUi.getState(), 'confirm').mockResolvedValue(true)
    const execute = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(git, 'branchMutation').mockImplementation(async (_, __, run) => {
      await run()
      return true
    })
    vi.spyOn(api, 'gitCleanupExecute').mockImplementation(execute)
    const host = document.createElement('div')
    document.body.append(host)
    const renderer = createRoot(host)
    try {
      await act(async () =>
        renderer.render(<GitCleanupDialog root="/fixture" kind="organize" onClose={() => {}} />),
      )
      const search = host.querySelector<HTMLInputElement>('input[type=search]')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          search,
          'topic/',
        )
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const [all, ...boxes] = host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')
      expect(boxes).toHaveLength(101)
      await act(async () => all.click())
      expect(all.checked).toBe(true)
      expect(boxes[0].checked).toBe(false)
      await act(async () => boxes.at(-1)!.click())
      const button = host.querySelectorAll<HTMLButtonElement>('footer button')[force ? 0 : 1]
      const names = branches
        .filter((row) => !row.protected && row.name.startsWith('topic/') && (force || row.merged))
        .map((row) => row.name)
      expect(button.textContent).toContain('(' + names.length + ')')
      await act(async () => button.click())
      expect(confirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          details: force
            ? [...names, { label: 'Remote branch · origin/one', tone: 'remote' }]
            : names,
        }),
      )
      expect(execute).toHaveBeenCalledWith(
        '/fixture',
        expect.objectContaining({ selected: names, force, deleteRemote: force }),
      )
    } finally {
      await act(async () => renderer.unmount())
      host.remove()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)
