import type { Project } from './api'
import type { RepositoryPage } from './model'

// Keep at most four 50-row pages in a picker window. The selection lives
// independently so that paging through a large organization never loses it.
const pagesPerWindow = 4
export type Catalog = {
  projects: Project[]
  first: number
  page: number
  more: boolean
  search: string
  github?: RepositoryPage['github']
  restricted?: boolean
  publicRead?: boolean
}

export function catalogPage(
  previous: Catalog | undefined,
  result: RepositoryPage,
  page: number,
  search: string,
): Catalog {
  const append =
    previous && previous.search === search && page === previous.page + 1 && !fullWindow(previous)
  const rows = new Map((append ? previous.projects : []).map((p) => [p.id, p]))
  for (const { id, path } of result.items) rows.set(id, { id, path })
  const list: Catalog = {
    projects: [...rows.values()],
    first: append ? previous.first : page,
    page,
    more: result.more,
    search,
  }
  if (result.publicRead) list.publicRead = true
  const prior = append ? previous.github : undefined
  if (result.github) {
    // Owner type and access details are transient. Never spread them into saved projects.
    const organizations = new Set(prior?.organizations)
    for (const { id } of result.items) organizations.delete(id)
    for (const id of result.github.organizations) organizations.add(id)
    list.github = {
      organizations: [...organizations],
      ownedTotal: result.github.ownedTotal ?? prior?.ownedTotal,
      sso: result.github.sso || prior?.sso,
    }
  }
  if (result.restricted || (append && previous.restricted)) list.restricted = true
  return list
}

export function fullWindow(list: Catalog) {
  return list.page - list.first + 1 >= pagesPerWindow
}

export function previousPage(list: Catalog) {
  return Math.max(1, list.first - (list.github ? pagesPerWindow : 1))
}

export function githubScope(list: Catalog, login: string) {
  if (!list.github) return
  const owner = login.toLowerCase() + '/'
  const owned = list.projects.filter((p) => p.path.toLowerCase().startsWith(owner)).length
  const organizations = list.github.organizations.length
  return {
    owned,
    organizations,
    shared: list.projects.length - owned - organizations,
    restricted: list.first === 1 && !list.more && owned < (list.github.ownedTotal ?? 0),
    sso: list.github.sso,
  }
}

export function canLookUp(query: string, gitlab: boolean) {
  if (!query) return false
  if (gitlab) return true
  const parts = query.split('/')
  return (
    parts.length === 2 &&
    parts.every((s) => s !== '.' && s !== '..' && /^[\p{L}\p{N}._-]+$/u.test(s))
  )
}
