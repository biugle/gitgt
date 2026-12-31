import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { applyLocale, t } from '../i18n'
import { api, type GitCommandHistoryEntry } from '../lib/ipc'
import { copyText } from '../lib/clipboard'
import { useUi } from '../store/ui'
import { GitCommandHistoryDialog } from './GitCommandHistoryDialog'
import { recordCapturedError } from '../../../lib/error-log-api'

vi.mock('../../../lib/error-log-api', () => ({
  recordCapturedError: vi.fn(),
  recordErrorLog: vi.fn(),
}))

const subscribe = vi.hoisted(() => vi.fn(async (_name: string) => () => {}))
vi.mock('@tauri-apps/api/event', () => ({ listen: subscribe }))
vi.mock('../lib/clipboard', () => ({ copyText: vi.fn() }))

it.each(['git-command-history:changed', 'git-command-history:cleared'])(
  'stops loading the abandoned project when it closes during %s',
  async (target) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const read = vi.spyOn(api, 'gitCommandHistory').mockResolvedValue([])
    const renderer = createRoot(document.createElement('div'))
    const stop = vi.fn()
    let resume!: () => void
    const pending = new Promise<void>((resolve) => {
      resume = resolve
    })
    subscribe.mockReset().mockImplementation(async (name) => {
      if (name === target) await pending
      return stop
    })
    try {
      await act(async () =>
        renderer.render(<GitCommandHistoryDialog root="/old" onClose={() => {}} />),
      )
      expect(subscribe.mock.calls.map(([name]) => name)).toContain(target)
      const count = subscribe.mock.calls.length
      await act(async () => renderer.render(null))
      await act(async () => resume())
      expect(subscribe).toHaveBeenCalledTimes(count)
      expect(stop).toHaveBeenCalledTimes(count)
      expect(read).not.toHaveBeenCalled()
    } finally {
      resume()
      await act(async () => renderer.unmount())
      subscribe.mockReset()
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  },
)

function record(
  id: string,
  startedAt: number,
  command: string,
  operationType: string,
): GitCommandHistoryEntry {
  return {
    id,
    startedAt,
    command,
    operationType,
    stdout: `output-${id}`,
    stderr: '',
    status: 'success',
    exitCode: 0,
    durationMs: 18,
    result: `result-${id}`,
  }
}

it('opens the newest command, allows multiple rows, selects a single-row mode, and copies full records', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const root = '/command-history-ui-test'
  const older = record('older', 1765200000000, 'git rebase --abort', 'rebase')
  const latest = record('latest', 1765300000000, 'git rebase -i --rebase-merges HEAD~2', 'reword')
  vi.spyOn(api, 'gitCommandHistory').mockResolvedValue([older, latest])

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root={root} onClose={() => {}} />),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.querySelectorAll('[data-command-record]')).toHaveLength(2)),
    )

    const records = [...host.querySelectorAll<HTMLElement>('[data-command-record]')]
    expect(records.map((item) => item.dataset.commandRecordId)).toEqual(['latest', 'older'])
    const latestToggle = records[0].querySelector<HTMLButtonElement>('[aria-expanded]')!
    const olderToggle = records[1].querySelector<HTMLButtonElement>('[aria-expanded]')!
    expect(latestToggle.getAttribute('aria-expanded')).toBe('true')
    expect(olderToggle.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelectorAll('[data-command-record-details]')).toHaveLength(1)
    expect(records[0].textContent).toContain(t('git.rebase.message'))
    expect(records[0].textContent).toContain(latest.command)
    expect(records[0].textContent).toContain(t('git.commandHistory.success'))
    expect(records[1].textContent).toContain(t('git.commandHistory.aborted'))

    await act(async () => olderToggle.click())
    expect(records[0].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelectorAll('[data-command-record-details]')).toHaveLength(2)

    const modeLabel = `${t('git.commandHistory.viewMultiple')}: ${t('git.commandHistory.viewHint')}`
    const viewPicker = host.querySelector<HTMLButtonElement>(`button[aria-label="${modeLabel}"]`)!
    expect(viewPicker.getAttribute('aria-haspopup')).toBe('menu')
    await act(async () => viewPicker.click())
    const viewOptions = [...host.querySelectorAll<HTMLButtonElement>('[data-menu-index]')]
    const multipleOption = viewOptions.find(
      (button) => button.textContent?.trim() === t('git.commandHistory.viewMultiple'),
    )!
    const singleOption = viewOptions.find(
      (button) => button.textContent?.trim() === t('git.commandHistory.viewSingle'),
    )!
    expect(multipleOption.getAttribute('aria-pressed')).toBe('true')
    expect(singleOption.getAttribute('aria-pressed')).toBe('false')
    await act(async () => singleOption.click())

    expect(records[0].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelectorAll('[data-command-record-details]')).toHaveLength(1)

    await act(async () => olderToggle.click())
    expect(records[0].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false')
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')

    const copy = records[1].querySelector<HTMLButtonElement>(
      `button[aria-label="${t('git.commandHistory.copyRecord')}"]`,
    )!
    await act(async () => copy.click())
    expect(copyText).toHaveBeenCalledWith(
      expect.stringContaining('$ git rebase --abort'),
      t('git.commandHistory.copyRecord'),
    )
    expect(copyText).toHaveBeenCalledWith(
      expect.stringContaining('output-older'),
      expect.any(String),
    )
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')

    const singleLabel = `${t('git.commandHistory.viewSingle')}: ${t('git.commandHistory.viewHint')}`
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${singleLabel}"]`)!.click(),
    )
    const allOption = [...host.querySelectorAll<HTMLButtonElement>('[data-menu-index]')].find(
      (button) => button.textContent?.trim() === t('git.commandHistory.viewAll'),
    )!
    await act(async () => allOption.click())
    expect(host.querySelectorAll('[data-command-record-details]')).toHaveLength(2)
    expect(records[0].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')

    await act(async () => latestToggle.click())
    expect(host.querySelectorAll('[data-command-record-details]')).toHaveLength(1)
    expect(records[0].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false')
    expect(records[1].querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true')
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('marks only explicit local tag transactions dangerous and preserves the real command', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const command = "git -C '/repo with spaces' -c color.ui=false update-ref --stdin"
  vi.spyOn(api, 'gitCommandHistory').mockResolvedValue([
    record('delete', 5, command, 'tag'),
    record('action', 4, command, 'action'),
    record('plain', 3, 'git update-ref refs/tags/v1 HEAD', 'tag'),
    record('create', 2, 'git tag v1', 'tag'),
    record('internal', 1, command, ''),
  ])

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root="/history-tags" onClose={() => {}} />),
    )
    const header = (id: string) =>
      host.querySelector(`[data-command-record-id="${id}"] [data-command-record-header]`)
    expect(header('delete')?.textContent).toContain('git update-ref --stdin')
    expect(
      header('delete')?.querySelector('[title="tag"]')?.classList.contains('text-danger'),
    ).toBe(true)
    for (const id of ['action', 'plain', 'create']) {
      expect(header(id)).not.toBeNull()
      expect(header(id)?.querySelector('.text-danger')).toBeNull()
    }
    expect(header('internal')).toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('ignores a manual history refresh that finishes after the dialog switches projects', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const firstRoot = '/command-history-first-project'
  const secondRoot = '/command-history-second-project'
  const firstRecord = record('first-project', 1765300000000, 'git fetch origin', 'fetch')
  const staleRecord = record('stale-first-project', 1765300001000, 'git push origin main', 'push')
  const secondRecord = record('second-project', 1765300002000, 'git pull origin main', 'pull')
  let resolveStale!: (records: GitCommandHistoryEntry[]) => void
  const staleResponse = new Promise<GitCommandHistoryEntry[]>((resolve) => {
    resolveStale = resolve
  })
  let firstRootReads = 0
  const readHistory = vi.spyOn(api, 'gitCommandHistory').mockImplementation((root) => {
    if (root === firstRoot) {
      firstRootReads++
      return firstRootReads === 1 ? Promise.resolve([firstRecord]) : staleResponse
    }
    return Promise.resolve([secondRecord])
  })

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root={firstRoot} onClose={() => {}} />),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(host.querySelector('[data-command-record-id="first-project"]')).not.toBeNull(),
      ),
    )

    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(
          `button[aria-label="${t('git.commandHistory.refresh')}"]`,
        )!
        .click(),
    )
    await act(async () => vi.waitFor(() => expect(readHistory).toHaveBeenCalledTimes(2)))

    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root={secondRoot} onClose={() => {}} />),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(host.querySelector('[data-command-record-id="second-project"]')).not.toBeNull(),
      ),
    )

    await act(async () => resolveStale([staleRecord]))
    expect(host.querySelector('[data-command-record-id="second-project"]')).not.toBeNull()
    expect(host.querySelector('[data-command-record-id="stale-first-project"]')).toBeNull()
    expect(readHistory).toHaveBeenCalledWith(firstRoot)
    expect(readHistory).toHaveBeenCalledWith(secondRoot)
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('does not apply a pending clear confirmation to a different project tab', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const initialUi = useUi.getState()
  const firstRoot = '/command-history-clear-first-project'
  const secondRoot = '/command-history-clear-second-project'
  const firstRecord = record('clear-first-project', 1765300000000, 'git fetch origin', 'fetch')
  const secondRecord = record('clear-second-project', 1765300001000, 'git pull origin main', 'pull')
  let answerConfirmation!: (confirmed: boolean) => void
  const confirmation = new Promise<boolean>((resolve) => {
    answerConfirmation = resolve
  })
  const confirm = vi.fn(() => confirmation)
  const clearHistory = vi.spyOn(api, 'gitClearCommandHistory').mockResolvedValue(12)
  vi.spyOn(api, 'gitCommandHistory').mockImplementation((root) =>
    Promise.resolve([root === firstRoot ? firstRecord : secondRecord]),
  )
  useUi.setState({ confirm })

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root={firstRoot} onClose={() => {}} />),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(host.querySelector('[data-command-record-id="clear-first-project"]')).not.toBeNull(),
      ),
    )

    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(`button[aria-label="${t('git.commandHistory.clear')}"]`)!
        .click(),
    )
    expect(confirm).toHaveBeenCalledTimes(1)

    await act(async () =>
      renderer.render(<GitCommandHistoryDialog root={secondRoot} onClose={() => {}} />),
    )
    await act(async () =>
      vi.waitFor(() =>
        expect(
          host.querySelector('[data-command-record-id="clear-second-project"]'),
        ).not.toBeNull(),
      ),
    )

    await act(async () => answerConfirmation(true))
    expect(clearHistory).not.toHaveBeenCalled()
    expect(host.querySelector('[data-command-record-id="clear-second-project"]')).not.toBeNull()
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    useUi.setState(initialUi, true)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('logs command history read failures without copying command history data', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  applyLocale('en')
  const failure = new Error('history store is unavailable')
  vi.mocked(recordCapturedError).mockClear()
  vi.spyOn(api, 'gitCommandHistory').mockRejectedValue(failure)

  const host = document.createElement('div')
  document.body.append(host)
  const renderer = createRoot(host)
  try {
    await act(async () =>
      renderer.render(
        <GitCommandHistoryDialog root="/command-history-failure" onClose={() => {}} />,
      ),
    )
    await act(async () =>
      vi.waitFor(() => expect(host.textContent).toContain('Could not read command history')),
    )
    expect(recordCapturedError).toHaveBeenCalledWith(
      failure,
      'git-command-history-load',
      'Could not load Git command history.',
    )
  } finally {
    await act(async () => renderer.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
