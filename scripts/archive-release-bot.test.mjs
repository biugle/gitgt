import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const archive = createRequire(import.meta.url)('./archive-release-bot.cjs')

test('the bot retries non-forced main updates, preserves concurrent work and is idempotent', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gitgt-bot-'))
  try {
    mkdirSync(join(directory, 'changes'))
    const version = '1.0.0'
    writeFileSync(
      join(directory, 'changes/releases.json'),
      JSON.stringify([
        { version, notes: 'English', notesByLanguage: { en: 'English', zh: '中文' } },
      ]),
    )
    writeFileSync(
      join(directory, 'downloads.json'),
      JSON.stringify({ version, local: false, assets: [] }),
    )
    writeFileSync(join(directory, 'release-fragment.md'), '# Unreleased\n\n- Released.\n')
    writeFileSync(join(directory, 'release-fragment.zh.md'), '# 尚未发布\n\n- 已发布。\n')
    const files = new Map([
      ['changes/releases.json', '[]'],
      ['changes/unreleased.md', '# Unreleased\n\n- Released.\n'],
      ['changes/unreleased.zh.md', '# 尚未发布\n\n- 已发布。\n'],
      ['site/published-release.json', '{"version":"0.9.0"}'],
    ])
    const updates = [],
      authors = []
    let tree,
      parent = 1,
      contend = true
    const github = {
      rest: {
        git: {
          getRef: async () => ({ data: { object: { sha: `parent-${parent}` } } }),
          getCommit: async () => ({ data: { tree: { sha: 'base-tree' } } }),
          createTree: async (args) => {
            tree = args.tree
            return { data: { sha: 'new-tree' } }
          },
          createCommit: async (args) => {
            authors.push(args)
            return { data: { sha: 'new-commit' } }
          },
          updateRef: async (args) => {
            updates.push(args)
            if (contend) {
              contend = false
              parent++
              files.set(
                'changes/unreleased.md',
                '# Unreleased\n\n- Released.\n\n- Concurrent feature.\n',
              )
              throw Object.assign(new Error('Main moved'), { status: 422 })
            }
            for (const entry of tree) files.set(entry.path, entry.content)
          },
        },
        repos: {
          getContent: async ({ path }) => {
            if (!files.has(path)) throw Object.assign(new Error('Missing'), { status: 404 })
            const value = files.get(path)
            return {
              data: {
                type: 'file',
                encoding: 'base64',
                size: Buffer.byteLength(value),
                content: Buffer.from(value).toString('base64'),
              },
            }
          },
        },
      },
    }
    const args = {
      github,
      context: { repo: { owner: 'owner', repo: 'repo' } },
      core: { info() {} },
      version,
      directory,
    }
    await archive(args)
    assert.equal(updates.length, 2)
    assert(updates.every((update) => update.ref === 'heads/main' && update.force === false))
    assert.deepEqual(authors.at(-1).parents, ['parent-2'])
    assert.equal(authors.at(-1).author.name, 'github-actions[bot]')
    assert.equal(files.get('changes/unreleased.md'), '# Unreleased\n\n- Concurrent feature.\n')
    assert.equal(JSON.parse(files.get('site/published-release.json')).version, version)
    await archive(args)
    assert.equal(updates.length, 2)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
