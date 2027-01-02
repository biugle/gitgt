import { expect, it } from 'vitest'
import { platformHost, gitAccounts, helperSuffix } from './accounts'

it.each([
  ['git.example.net', 'git.example.net'],
  ['https://Git.Example.net:443/Team/', 'git.example.net/Team'],
  ['https://NAS:8443/Gitea/Company/', 'nas:8443/Gitea/Company'],
  ['127.0.0.1:3000/', '127.0.0.1:3000'],
])('normalizes Gitea server %s while preserving the installation prefix', (address, canonical) => {
  expect(platformHost('gitea', address)).toBe(canonical)
})
it.each([
  'http://git.example.net',
  'https://me:password@git.example.net',
  'https://git.example.net:0/',
  'host/path/../other',
  'host//other',
  'host/path/%2e',
  'host?x',
  'host#fragment',
  'gitlab.com',
  'github.com:8443/path',
  'gitee.com/fork',
])('rejects ambiguous or invalid Gitea bases before making a request to %s', (address) => {
  expect(platformHost('gitea', address)).toBe('')
})

it.each(['github', 'gitee'] as const)(
  'keeps %s tokens on the official host regardless of stale instance input',
  (provider) => {
    for (const address of ['', 'git.other.test', 'http://host', 'https://user:secret@host']) {
      expect(platformHost(provider, address)).toBe(provider + '.com')
    }
  },
)

it.each([
  ['gitlab.com', 'gitlab.com'],
  ['https://GitLab.Example.net:443/', 'gitlab.example.net'],
  ['git.lab:8443', 'git.lab:8443'],
])('normalizes GitLab instance %s without an installation path', (address, canonical) => {
  expect(platformHost('gitlab', address)).toBe(canonical)
})

it.each(['gitlab', 'gitea'] as const)(
  'rejects unsafe %s server input before using a token',
  (provider) => {
    for (const address of [
      '',
      'http://git.lab',
      'user:secret@host',
      'host?x',
      'host#x',
      'host:0',
      'host/../x',
      'github.com',
      'gitee.com',
    ]) {
      expect(platformHost(provider, address)).toBe('')
    }
    expect(platformHost('gitlab', 'git.lab/Team')).toBe('')
    expect(platformHost('gitea', 'git.lab/Team')).toBe('git.lab/Team')
  },
)

it('resolves scoped helpers only within the most specific verified installation', () => {
  const host = 'git.example.org:8443'
  const known = ['/Group', '/Group/sub'].map((suffix) => ({
    provider: 'gitea' as const,
    host: host + suffix,
    login: 'alice',
  }))
  for (const path of ['/Group/sub', '/Group/sub/project/repo.git', '/Group/other/repo.git']) {
    const entries = gitAccounts('https://' + host + path, 'alias', known)
    expect(entries).toHaveLength(1)
    const base = path.startsWith('/Group/sub') ? '/Group/sub' : '/Group'
    expect(entries[0]).toMatchObject({
      provider: 'gitea',
      host: host + base,
      path,
      gitUsername: 'alias',
    })
    expect(helperSuffix(entries[0])).toBe(path.slice(base.length))
  }
  for (const outside of ['/', '/Group2/x', '/group/sub/x']) {
    expect(gitAccounts('https://' + host + outside, 'alias', known)).toEqual([])
  }
})
