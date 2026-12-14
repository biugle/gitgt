import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import {
  assertDraftRelease,
  clearDraftAssets,
  GitHubReleaseApi,
  graphQLEndpoint,
  MAX_DRAFT_ASSETS,
  prepareDraftRelease,
  publishDraftRelease,
  releaseAssetUploadUrl,
  uploadDraftAssets,
  uploadReleaseAsset,
} from './release-github.mjs'

const draft = {
  id: 'R_kgDOExample',
  databaseId: 481061096,
  tagName: 'v0.1.10',
  isDraft: true,
  isPrerelease: false,
}

test('routes GraphQL and release uploads through the correct GitHub hosts', () => {
  assert.equal(
    graphQLEndpoint({ GITHUB_API_URL: 'https://api.github.com' }).href,
    'https://api.github.com/graphql',
  )
  assert.equal(
    graphQLEndpoint({ GITHUB_API_URL: 'https://ghe.example/api/v3' }).href,
    'https://ghe.example/api/graphql',
  )

  const publicUpload = releaseAssetUploadUrl({
    serverUrl: 'https://github.com',
    owner: 'biugle',
    repository: 'gitgt',
    databaseId: draft.databaseId,
    name: 'GitGT test.dmg',
  })
  assert.equal(publicUpload.hostname, 'uploads.github.com')
  assert.equal(publicUpload.pathname, '/repos/biugle/gitgt/releases/481061096/assets')
  assert.equal(publicUpload.searchParams.get('name'), 'GitGT test.dmg')

  const enterpriseUpload = releaseAssetUploadUrl({
    serverUrl: 'https://ghe.example',
    owner: 'biugle',
    repository: 'gitgt',
    databaseId: draft.databaseId,
    name: 'GitGT.exe',
  })
  assert.equal(
    enterpriseUpload.href,
    'https://ghe.example/api/uploads/repos/biugle/gitgt/releases/481061096/assets?name=GitGT.exe',
  )
  assert.throws(
    () =>
      releaseAssetUploadUrl({
        serverUrl: 'https://github.com',
        owner: 'biugle',
        repository: 'gitgt',
        databaseId: 0,
        name: 'bad.zip',
      }),
    /database ID/,
  )
})

test('uses tag-scoped GraphQL for draft lookup and does not request a REST release by ID', async () => {
  let request
  const api = new GitHubReleaseApi({
    environment: {
      GITHUB_REPOSITORY: 'biugle/gitgt',
      GITHUB_TOKEN: 'test-token',
      GITHUB_API_URL: 'https://api.github.com',
    },
    fetchImpl: async (url, options) => {
      request = { url, options }
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { repository: { id: 'REPO_1', release: draft } } }),
      }
    },
  })

  const result = await api.getRelease('v0.1.10')
  assert.equal(result.repositoryId, 'REPO_1')
  assert.equal(result.release.databaseId, draft.databaseId)
  assert.equal(request.url.href, 'https://api.github.com/graphql')
  assert.equal(request.options.headers.Authorization, 'Bearer test-token')
  const body = JSON.parse(request.options.body)
  assert.match(body.query, /release\(tagName: \$tagName\)/)
  assert.doesNotMatch(body.query, /releases\/\d+/)
  assert.equal(body.variables.tagName, 'v0.1.10')
})

test('reports GraphQL permission failures without exposing the token', async () => {
  const api = new GitHubReleaseApi({
    environment: {
      GITHUB_REPOSITORY: 'biugle/gitgt',
      GITHUB_TOKEN: 'do-not-print-this-token',
    },
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Resource not accessible by integration' }),
    }),
  })

  await assert.rejects(api.getRelease('v0.1.10'), (error) => {
    assert.match(error.message, /HTTP 403/)
    assert.match(error.message, /Resource not accessible by integration/)
    assert.doesNotMatch(error.message, /do-not-print-this-token/)
    return true
  })
})

test('clears a draft only after all GraphQL pages and the draft identity are verified', async () => {
  const deleted = []
  const pages = [
    {
      release: draft,
      nodes: [
        { id: 'ASSET_1', name: 'old-one.zip' },
        { id: 'ASSET_2', name: 'old-two.zip' },
      ],
      pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
    },
    {
      release: draft,
      nodes: [{ id: 'ASSET_3', name: 'old-three.zip' }],
      pageInfo: { hasNextPage: false, endCursor: null },
    },
  ]
  const cursors = []
  const api = {
    listReleaseAssets: async (_tag, after) => {
      cursors.push(after)
      return pages.shift()
    },
    getRelease: async () => ({ release: draft }),
    deleteReleaseAsset: async (id) => deleted.push(id),
  }

  assert.equal(
    await clearDraftAssets(api, { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId }),
    3,
  )
  assert.deepEqual(cursors, [undefined, 'cursor-1'])
  assert.deepEqual(deleted, ['ASSET_1', 'ASSET_2', 'ASSET_3'])
  assert.equal(MAX_DRAFT_ASSETS, 1000)
})

test('refuses a published, changed, oversized, or malformed draft before deleting assets', async () => {
  const deleted = []
  const asset = { id: 'ASSET_1', name: 'old.zip' }
  const apiFor = (release, pageInfo = { hasNextPage: false, endCursor: null }) => ({
    listReleaseAssets: async () => ({ release, nodes: [asset], pageInfo }),
    getRelease: async () => ({ release }),
    deleteReleaseAsset: async (id) => deleted.push(id),
  })

  await assert.rejects(
    clearDraftAssets(apiFor({ ...draft, isDraft: false }), {
      tag: 'v0.1.10',
      expectedDatabaseId: draft.databaseId,
    }),
    /expected unpublished draft/,
  )
  await assert.rejects(
    clearDraftAssets(apiFor({ ...draft, databaseId: draft.databaseId + 1 }), {
      tag: 'v0.1.10',
      expectedDatabaseId: draft.databaseId,
    }),
    /expected unpublished draft/,
  )
  await assert.rejects(
    clearDraftAssets(
      {
        listReleaseAssets: async (_tag, after) => ({
          release: draft,
          nodes: after ? [asset] : [asset, { id: 'ASSET_2', name: 'two.zip' }],
          pageInfo: after
            ? { hasNextPage: false, endCursor: null }
            : { hasNextPage: true, endCursor: 'next' },
        }),
        getRelease: async () => ({ release: draft }),
        deleteReleaseAsset: async (id) => deleted.push(id),
      },
      { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId, maximum: 2 },
    ),
    /more than 2/,
  )
  await assert.rejects(
    clearDraftAssets(
      {
        listReleaseAssets: async () => ({
          release: draft,
          nodes: [{ id: 'ASSET_1' }],
          pageInfo: { hasNextPage: false, endCursor: null },
        }),
        getRelease: async () => ({ release: draft }),
        deleteReleaseAsset: async (id) => deleted.push(id),
      },
      { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId },
    ),
    /malformed release asset/,
  )
  assert.deepEqual(deleted, [])
})

test('manual recovery cannot create a missing draft while tag pushes can prepare one', async () => {
  let created = 0
  let updateInput
  let currentRelease = null
  const api = {
    getRelease: async () => ({ repositoryId: 'REPO_1', release: currentRelease }),
    createRelease: async (input) => {
      created++
      assert.equal(input.repositoryId, 'REPO_1')
      assert.equal(input.targetCommitish, 'a'.repeat(40))
      currentRelease = draft
      return draft
    },
    updateRelease: async (input) => {
      updateInput = input
      return draft
    },
    listReleaseAssets: async () => ({
      release: draft,
      nodes: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    }),
    deleteReleaseAsset: async () => assert.fail('No assets should be deleted'),
  }

  await assert.rejects(
    prepareDraftRelease(api, {
      tag: 'v0.1.10',
      version: '0.1.10',
      sourceSha: 'a'.repeat(40),
      notes: 'Release notes',
      recovery: true,
    }),
    /requires an existing unpublished draft/,
  )
  assert.equal(created, 0)

  const result = await prepareDraftRelease(api, {
    tag: 'v0.1.10',
    version: '0.1.10',
    sourceSha: 'a'.repeat(40),
    notes: 'Release notes',
    recovery: false,
  })
  assert.equal(created, 1)
  assert.equal(result.removedAssets, 0)
  assert.equal(updateInput.draft, true)
  assert.equal(updateInput.targetCommitish, 'a'.repeat(40))
})

test('publishes only a verified draft and selects latest through GraphQL', async () => {
  let updateInput
  const api = {
    getRelease: async () => ({ release: draft }),
    updateRelease: async (input) => {
      updateInput = input
      return { ...draft, isDraft: false }
    },
  }
  const result = await publishDraftRelease(api, {
    tag: 'v0.1.10',
    version: '0.1.10',
    notes: 'Release notes',
    makeLatest: true,
  })
  assert.equal(result.isDraft, false)
  assert.equal(updateInput.releaseId, draft.id)
  assert.equal(updateInput.draft, false)
  assert.equal(updateInput.makeLatest, true)

  api.getRelease = async () => ({ release: { ...draft, isDraft: false } })
  await assert.rejects(
    publishDraftRelease(api, {
      tag: 'v0.1.10',
      version: '0.1.10',
      notes: 'Release notes',
      makeLatest: true,
    }),
    /unpublished draft/,
  )
  await assert.rejects(
    publishDraftRelease(api, {
      tag: 'v0.1.10-rc.1',
      version: '0.1.10-rc.1',
      notes: 'Release notes',
      makeLatest: true,
    }),
    /Prereleases cannot/,
  )
})

test('uploads a bounded file stream through the release asset POST endpoint', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gitgt-release-upload-'))
  const filePath = join(directory, 'package.dmg')
  const contents = Buffer.from('archive contents')
  writeFileSync(filePath, contents)
  let requestInfo
  const server = createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      requestInfo = {
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        contentType: request.headers['content-type'],
        contentLength: request.headers['content-length'],
        body: Buffer.concat(chunks),
      }
      response.writeHead(201, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({ name: 'package.dmg', size: contents.length, state: 'uploaded' }),
      )
    })
  })
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  t.after(async () => {
    await new Promise((resolveClose) => server.close(resolveClose))
    rmSync(directory, { recursive: true, force: true })
  })

  const address = server.address()
  const result = await uploadReleaseAsset({
    url: new URL(
      'http://127.0.0.1:' +
        address.port +
        '/repos/biugle/gitgt/releases/42/assets?name=package.dmg',
    ),
    token: 'test-token',
    filePath,
    expectedName: 'package.dmg',
    expectedSize: contents.length,
  })
  assert.equal(result.name, 'package.dmg')
  assert.equal(requestInfo.method, 'POST')
  assert.equal(requestInfo.url, '/repos/biugle/gitgt/releases/42/assets?name=package.dmg')
  assert.equal(requestInfo.authorization, 'Bearer test-token')
  assert.equal(requestInfo.contentType, 'application/octet-stream')
  assert.equal(Number(requestInfo.contentLength), contents.length)
  assert.deepEqual(requestInfo.body, contents)
})

test('upload retries can safely start from a clean draft and reject duplicate asset names', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gitgt-release-upload-'))
  try {
    const first = join(directory, 'one', 'package.zip')
    const second = join(directory, 'two', 'package.zip')
    const only = join(directory, 'only.zip')
    const draftDirectory = join(directory, 'assets')
    const deleted = []
    const uploaded = []
    const release = { ...draft }
    const api = {
      getRelease: async () => ({ release }),
      listReleaseAssets: async () => ({
        release,
        nodes: [{ id: 'STALE_1', name: 'stale.zip' }],
        pageInfo: { hasNextPage: false, endCursor: null },
      }),
      deleteReleaseAsset: async (id) => deleted.push(id),
      uploadAsset: async (_databaseId, path) => uploaded.push(basename(path)),
    }
    mkdirSync(join(directory, 'one'), { recursive: true })
    mkdirSync(join(directory, 'two'), { recursive: true })
    mkdirSync(draftDirectory)
    writeFileSync(first, 'one')
    writeFileSync(second, 'two')
    writeFileSync(only, 'asset')
    writeFileSync(join(draftDirectory, 'one.zip'), 'old')

    await assert.rejects(
      uploadDraftAssets(api, { tag: 'v0.1.10', inputs: [first, second] }),
      /duplicate/,
    )
    assert.deepEqual(deleted, [])
    assert.deepEqual(uploaded, [])

    assert.deepEqual(
      await uploadDraftAssets(api, { tag: 'v0.1.10', inputs: [draftDirectory, only] }),
      ['one.zip', 'only.zip'],
    )
    assert.deepEqual(deleted, ['STALE_1'])
    assert.deepEqual(uploaded, ['one.zip', 'only.zip'])
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
