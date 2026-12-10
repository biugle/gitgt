import { describe, expect, it } from 'vitest'
import type { GitCommandHistoryEntry } from '../lib/ipc'
import { commandResultKind, commandSummary, historyOperation } from '../lib/gitCommandHistory'
import gitLimits from '../lib/gitUiLimits.json'
import { insertRecord } from './GitCommandHistoryDialog'

function record(index: number): GitCommandHistoryEntry {
  return {
    id: String(index),
    startedAt: index,
    command: `git status ${index}`,
    operationType: '',
    stdout: '',
    stderr: '',
    status: 'success',
    exitCode: 0,
    durationMs: 1,
    result: '',
  }
}

describe('command history updates', () => {
  it('keeps the configured 99 newest records in descending start order for increasing histories', () => {
    let records: GitCommandHistoryEntry[] = []
    for (let index = 0; index < 250; index++) {
      records = insertRecord(records, record(index))
    }

    expect(gitLimits.commandHistory.maxEntries).toBe(99)
    expect(records).toHaveLength(gitLimits.commandHistory.maxEntries)
    expect(records.map((item) => item.startedAt)).toEqual(
      Array.from({ length: gitLimits.commandHistory.maxEntries }, (_, index) => 249 - index),
    )
  })

  it('replaces a running command in place without duplicating or dropping its order', () => {
    const records = [record(1), { ...record(2), status: 'running' as const }]
    const completed = { ...records[1], status: 'failure' as const, exitCode: 1 }
    const next = insertRecord(records, completed)

    expect(next).toHaveLength(2)
    expect(next.map((item) => item.id)).toEqual(['2', '1'])
    expect(next[0].status).toBe('failure')
    expect(next[0].exitCode).toBe(1)
  })

  it('sorts out-of-order command starts before applying the retention cap', () => {
    const records = [record(4), record(1), record(3)]
    const next = insertRecord(records, record(2))

    expect(next.map((item) => item.startedAt)).toEqual([4, 3, 2, 1])
  })

  it('keeps operation labels and hides legacy silent Git reads', () => {
    const current = record(1)
    expect(historyOperation({ ...current, operationType: 'fetch' })).toBe('fetch')
    expect(
      historyOperation({
        ...current,
        operationType: '',
        command: "git -C '/repo with spaces' -c color.branch=false pull origin main",
      }),
    ).toBe('pull')
    expect(historyOperation({ ...current, operationType: '', command: 'git status --short' })).toBe(
      null,
    )
    expect(
      historyOperation({
        ...current,
        operationType: '',
        command: 'git config --global user.name',
      }),
    ).toBe(null)
  })

  it('summarizes SourceTree-style Git boilerplate and classifies result states consistently', () => {
    expect(
      commandSummary(
        'git --no-optional-locks -c color.branch=false -c credential.helper=sourcetree pull --commit --rebase=true --log origin test',
      ),
    ).toBe('git pull --commit --rebase=true --log origin test')
    expect(
      commandResultKind({ ...record(1), command: 'git merge --abort', status: 'success' }),
    ).toBe('aborted')
    expect(commandResultKind({ ...record(1), status: 'success' })).toBe('success')
    expect(commandResultKind({ ...record(1), status: 'failure' })).toBe('failure')
    expect(commandResultKind({ ...record(1), status: 'cancelled' })).toBe('cancelled')
    expect(commandResultKind({ ...record(1), status: 'interrupted' })).toBe('other')
    expect(commandResultKind({ ...record(1), status: 'running' })).toBe('other')
  })
})
