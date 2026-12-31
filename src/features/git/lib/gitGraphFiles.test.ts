import { expect, it } from 'vitest'
import {
  gitCommitDay,
  gitFileRows,
  gitFileRowKey,
  gitFileRowPadding,
  gitFileTreeMinWidth,
} from './gitGraphFiles'
const files = [
  { path: 'src/z.ts', status: 'M' },
  { path: 'README.md', status: 'A' },
  { path: 'src/a.ts', status: 'D' },
]
it('sorts the displayed names and builds folders from only the loaded files', () => {
  expect(gitFileRows(files, 'list', new Set(), 'en').map((row) => row.path)).toEqual([
    'README.md',
    'src/a.ts',
    'src/z.ts',
  ])
  const tree = gitFileRows(files, 'tree', new Set(), 'en')
  expect(tree.map((row) => [row.path, row.depth])).toEqual([
    ['src', 0],
    ['src/a.ts', 1],
    ['src/z.ts', 1],
    ['README.md', 0],
  ])
  expect(tree[1].file?.status).toBe('D')
  expect(gitFileRows(files, 'tree', new Set(['src']), 'en').map((row) => row.path)).toEqual([
    'src',
    'README.md',
  ])
})
it('retains both sides of file and directory replacements regardless of order or nesting', () => {
  for (const path of ['src', 'a/中文/old.name']) {
    for (const status of ['D', 'A']) {
      const file = { path, status }
      const child = { path: `${path}/file.ts`, status: status === 'D' ? 'A' : 'D' }
      for (const items of [
        [file, child],
        [child, file],
      ]) {
        const rows = gitFileRows(items, 'tree', new Set(), 'en')
        const keys = rows.map((row) => gitFileRowKey(row.path, row.file))
        expect(new Set(keys).size).toBe(rows.length)
        expect(rows.flatMap((row) => row.file ?? [])).toEqual([child, file])
        const collapsed = gitFileRows(items, 'tree', new Set([path]), 'en')
        expect(collapsed.flatMap((row) => row.file ?? [])).toEqual([file])
      }
    }
  }
})
it('uses local calendar days across month boundaries rather than elapsed hours', () => {
  const now = new Date(2026, 11, 1, 0, 5)
  expect(gitCommitDay(new Date(2026, 11, 1, 0, 1).getTime() / 1000, now)).toBe('today')
  expect(gitCommitDay(new Date(2026, 10, 30, 0, 1).getTime() / 1000, now)).toBe('yesterday')
  expect(gitCommitDay(new Date(2026, 10, 29, 23, 59).getTime() / 1000, now)).toBeNull()
})

it('reserves tree scroll width for the deepest expanded row and shrinks again after collapse', () => {
  for (const depth of [1, 5, 25, 100]) {
    const path = Array.from({ length: depth }, (_, i) => `d${i}`).join('/') + '/file.ts'
    const items = [{ path, status: 'M' }]
    const rows = gitFileRows(items, 'tree', new Set(), 'en')
    expect(rows.at(-1)?.depth).toBe(depth)
    const expanded = gitFileTreeMinWidth(rows, 88)
    expect(expanded).toContain(`${gitFileRowPadding(depth) + 88}px`)
    const collapsed = gitFileRows(items, 'tree', new Set(['d0']), 'en')
    expect(gitFileTreeMinWidth(collapsed, 88)).toContain(`${gitFileRowPadding(0) + 88}px`)
  }
  expect(gitFileTreeMinWidth([], 88)).toBeUndefined()
})

it('keeps every status in menu order and reuses List collation within each nonempty group', () => {
  const categories = [
    ['A', '?'],
    ['M'],
    ['D'],
    ['R'],
    ['C'],
    ['T'],
    ['U', 'AA', 'DD', 'AU', 'UA', 'DU', 'UD', 'UU'],
    ['X', 'B', 'UNKNOWN'],
  ]
  const sample = categories.flatMap((statuses, group) =>
    statuses.flatMap((status, index) =>
      ['src/file10.ts', 'src/file2.ts', '子目录/Z.ts'].map((name) => ({
        path: `${group}-${index}/${name}`,
        status,
      })),
    ),
  )
  for (const locale of ['en', 'zh-CN']) {
    for (const input of [
      sample,
      [...sample].reverse(),
      sample.filter((file) => file.status !== 'M'),
    ]) {
      const before = [...input]
      const rows = gitFileRows(input, 'group', new Set(), locale)
      const list = gitFileRows(input, 'list', new Set(), locale)
      const expected = categories.flatMap((statuses) => {
        const members = list.filter((row) => statuses.includes(row.file!.status))
        return members.length
          ? [{ code: statuses[0], count: members.length }, ...members.map((row) => row.file)]
          : []
      })
      const headers = rows.flatMap((row) => row.group ?? [])
      expect(
        rows.map(({ group, file }) =>
          group ? { code: group.kind.code, count: group.files.length } : file,
        ),
      ).toEqual(expected)
      const collapsed = gitFileRows(
        input,
        'group',
        new Set(rows.filter((row) => row.group).map((row) => row.path)),
        locale,
      )
      expect(collapsed.map((row) => row.group)).toEqual(headers)
      expect(headers.flatMap((group) => group.files)).toEqual(rows.flatMap((row) => row.file ?? []))
      expect(
        rows.filter((row) => row.file).every((row) => row.name === row.path && row.depth === 1),
      ).toBe(true)
      expect(input).toEqual(before)
    }
  }
  expect(gitFileRows([], 'group', new Set(), 'en')).toEqual([])
})

it('separates a collapsed status group from a matching folder and file', () => {
  const items = [
    { path: 'A', status: 'A' },
    { path: 'A/file', status: '?' },
    { path: 'A/file2', status: 'M' },
  ]
  const rows = gitFileRows(items, 'group', new Set(['A']), 'en')
  expect(rows.flatMap((row) => row.file ?? [])).toEqual(items)
  const closed = new Set([rows[0].path])
  expect(gitFileRows(items, 'group', closed, 'en').flatMap((row) => row.file ?? [])).toEqual([
    items[2],
  ])
  expect(gitFileRows(items, 'tree', closed, 'en').filter((row) => row.file)).toHaveLength(3)
})
