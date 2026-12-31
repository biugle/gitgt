import { expect, it } from 'vitest'
import {
  canLookUp,
  catalogPage,
  fullWindow,
  githubScope,
  previousPage,
  type Catalog,
} from './catalog'

it('merges by stable project ID and keeps the latest names within each bounded window', () => {
  let list: Catalog | undefined
  for (let page = 1; page <= 50; page++) {
    const items = Array.from({ length: 50 }, (_, i) => ({
      id: String((page - 1) * 49 + i + 1),
      path: 'team/repo-' + page + '-' + i,
    }))
    list = catalogPage(list, { items, more: true }, page, '')
    expect(list.projects.length).toBeLessThanOrEqual(200)
    expect(new Set(list.projects.map((p) => p.id)).size).toBe(list.projects.length)
    expect(list.projects.find((p) => p.id === items[0].id)).toEqual(items[0])
    expect(fullWindow(list)).toBe(page % 4 === 0)
  }
  for (const [page, search] of [
    [1, ''],
    [49, ''],
    [51, 'other'],
  ] as const) {
    const empty = catalogPage(list, { items: [], more: false }, page, search)
    expect(empty).toEqual({ first: page, page, projects: [], more: false, search })
  }
})

it('offers exact path lookup only for owner/repo and free text on GitLab', () => {
  for (const term of ['org', 'team/name/sub', '../x', 'https://example.org/team', 'a/?b']) {
    expect(canLookUp(term, false)).toBe(false)
  }
  for (const term of ['org/example.test', '团队/项目', 'a_b/c-d']) {
    expect(canLookUp(term, false)).toBe(true)
  }
  expect(canLookUp('team', true)).toBe(true)
  expect(canLookUp('', true)).toBe(false)
})

it('classifies the current GitHub window by ID across duplicate, transferred and renamed projects', () => {
  for (const ownedTotal of [undefined, 1, 2]) {
    const first = catalogPage(
      undefined,
      {
        items: [
          { id: '1', path: 'ALICE/x' },
          { id: '2', path: 'alice-dev/y' },
          { id: '3', path: 'team/z' },
        ],
        more: true,
        github: { organizations: ['3'], ownedTotal, sso: true },
      },
      1,
      '',
    )
    expect(githubScope(first, 'alice')).toEqual({
      owned: 1,
      shared: 1,
      organizations: 1,
      restricted: false,
      sso: true,
    })
    const second = catalogPage(
      first,
      {
        items: [
          { id: '3', path: 'bob/z' },
          { id: '2', path: 'team/new' },
          { id: '4', path: 'team/w' },
        ],
        more: false,
        github: { organizations: ['2', '4'] },
      },
      2,
      '',
    )
    expect(githubScope(second, 'alice')).toEqual({
      owned: 1,
      shared: 1,
      organizations: 2,
      restricted: ownedTotal === 2,
      sso: true,
    })
    expect(second.projects.every((p) => Object.keys(p).length === 2)).toBe(true)
    const reset = catalogPage(
      second,
      { items: [], more: false, github: { organizations: [] } },
      1,
      '',
    )
    expect(githubScope(reset, 'bob')).toMatchObject({
      owned: 0,
      shared: 0,
      organizations: 0,
      restricted: false,
      sso: undefined,
    })
    expect(
      githubScope(catalogPage(second, { items: [], more: false }, 1, 'a/b'), 'alice'),
    ).toBeUndefined()
  }
})

it('returns to the beginning of the preceding GitHub window after a partial last page', () => {
  let list: Catalog | undefined
  for (let page = 1; page <= 27; page++) {
    list = catalogPage(
      list,
      {
        items: [{ id: String(page), path: 'team/name-' + page }],
        more: page < 27,
        github: { organizations: [String(page)] },
      },
      page,
      '',
    )
    expect(previousPage(list)).toBe(Math.max(1, (Math.floor((page - 1) / 4) - 1) * 4 + 1))
    expect(githubScope(list, 'other')?.organizations).toBe(1 + ((page - 1) % 4))
  }
})
