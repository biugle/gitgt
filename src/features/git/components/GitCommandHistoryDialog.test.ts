import { describe, expect, it } from 'vitest'
import type { GitCommandHistoryEntry } from '../lib/ipc'
import { historyOperation, insertRecord } from './GitCommandHistoryDialog'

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
  it('keeps the newest 30 records in chronological order for increasing histories', () => {
    let records: GitCommandHistoryEntry[] = []
    for (let index = 0; index < 250; index++) {
      records = insertRecord(records, record(index))
    }

    expect(records).toHaveLength(30)
    expect(records.map((item) => item.startedAt)).toEqual(
      Array.from({ length: 30 }, (_, index) => index + 220),
    )
  })

  it('replaces a running command in place without duplicating or dropping its order', () => {
    const records = [record(1), { ...record(2), status: 'running' as const }]
    const completed = { ...records[1], status: 'failure' as const, exitCode: 1 }
    const next = insertRecord(records, completed)

    expect(next).toHaveLength(2)
    expect(next.map((item) => item.id)).toEqual(['1', '2'])
    expect(next[1].status).toBe('failure')
    expect(next[1].exitCode).toBe(1)
  })

  it('sorts out-of-order command starts before applying the retention cap', () => {
    const records = [record(4), record(1), record(3)]
    const next = insertRecord(records, record(2))

    expect(next.map((item) => item.startedAt)).toEqual([1, 2, 3, 4])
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
})
