import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import {
  assertDraftRelease,
  clearDraftAssets,
  githubApiBaseUrl,
  GitHubReleaseApi,
  MAX_DRAFT_ASSETS,
  prepareDraftRelease,
  publishDraftRelease,
  releaseAssetUploadUrl,
  uploadDraftAssets,
  uploadReleaseAsset,
} from './release-github.mjs'

const draft = {
  id: 481061096,
  databaseId: 481061096,
  tagName: 'v0.1.10',
  isDraft: true,
  isPrerelease: false,
  uploadUrl: 'https://uploads.github.com/repos/biugle/gitgt/releases/481061096/assets{?name,label}',
  assets: [],
}

function apiDraft(overrides = {}) {
  return {
    id: draft.databaseId,
    tag_name: draft.tagName,
    draft: true,
    prerelease: false,
    upload_url:
      'https://uploads.github.com/repos/biugle/gitgt/releases/' +
      draft.databaseId +
      '/assets{?name,label}',
    assets: [],
    ...overrides,
  }
}

function apiResponse(value, status = 200) {
  return new Response(value === null ? null : JSON.stringify(value), { status })
}

test('routes REST reads and release uploads through the correct GitHub hosts', () => {
  assert.equal(
    githubApiBaseUrl({ GITHUB_API_URL: 'https://api.github.com' }).href,
    'https://api.github.com/',
  )
  assert.equal(
    githubApiBaseUrl({ GITHUB_API_URL: 'https://ghe.example/api/v3' }).href,
    'https://ghe.example/api/v3/',
  )
  assert.throws(
    () => githubApiBaseUrl({ GITHUB_API_URL: 'https://user:pass@api.github.com' }),
    /without credentials/,
  )

  const publicUpload = releaseAssetUploadUrl({
    serverUrl: 'https://github.com',
    owner: 'biugle',
    repository: 'gitgt',
    databaseId: draft.databaseId,
    name: 'GitGT test.dmg',
    uploadUrl:
      'https://uploads.github.com/repos/biugle/gitgt/releases/481061096/assets{?name,label}',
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
    uploadUrl:
      'https://ghe.example/api/uploads/repos/biugle/gitgt/releases/481061096/assets{?name,label}',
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
        databaseId: draft.databaseId,
        name: 'bad.zip',
        uploadUrl: 'https://attacker.example/releases/assets{?name,label}',
      }),
    /unexpected release asset upload URL/,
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

test('reads the release by tag and never performs a REST release read by database ID', async () => {
  const requests = []
  const api = new GitHubReleaseApi({
    environment: {
      GITHUB_REPOSITORY: 'biugle/gitgt',
      GITHUB_TOKEN: 'test-token',
      GITHUB_API_URL: 'https://api.github.com',
    },
    fetchImpl: async (url, options) => {
      requests.push({ url, options })
      return apiResponse(apiDraft({ assets: [{ id: 801, name: 'old.zip', size: 2 }] }))
    },
  })

  const result = await api.getRelease('v0.1.10')
  assert.equal(result.release.id, draft.databaseId)
  assert.equal(result.release.databaseId, draft.databaseId)
  assert.deepEqual(result.release.assets, [{ id: 801, name: 'old.zip', size: 2 }])
  assert.equal(
    requests[0].url.href,
    'https://api.github.com/repos/biugle/gitgt/releases/tags/v0.1.10',
  )
  assert.equal(requests[0].options.method, 'GET')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token')
  assert.equal(requests[0].options.headers['X-GitHub-Api-Version'], '2022-11-28')
  assert.equal(requests[0].options.body, undefined)
  assert.equal(requests.length, 1)
})

test('writes releases and deletes assets through direct REST mutations', async () => {
  const requests = []
  const api = new GitHubReleaseApi({
    environment: {
      GITHUB_REPOSITORY: 'biugle/gitgt',
      GITHUB_TOKEN: 'test-token',
    },
    fetchImpl: async (url, options) => {
      const body = options.body ? JSON.parse(options.body) : undefined
      requests.push({ url, options, body })
      if (options.method === 'DELETE') return apiResponse(null, 204)
      return apiResponse(
        apiDraft({
          draft: body.draft,
          prerelease: body.prerelease,
        }),
        options.method === 'POST' ? 201 : 200,
      )
    },
  })

  const created = await api.createRelease({
    tagName: 'v0.1.10',
    targetCommitish: 'a'.repeat(40),
    name: 'v0.1.10',
    description: 'Release notes',
    draft: true,
    prerelease: false,
  })
  assert.equal(created.databaseId, draft.databaseId)

  const published = await api.updateRelease({
    releaseId: draft.databaseId,
    tagName: 'v0.1.10',
    name: 'v0.1.10',
    description: 'Release notes',
    draft: false,
    prerelease: false,
    makeLatest: true,
  })
  assert.equal(published.isDraft, false)
  await api.deleteReleaseAsset(801)

  assert.deepEqual(
    requests.map(({ options, url }) => [options.method, url.pathname]),
    [
      ['POST', '/repos/biugle/gitgt/releases'],
      ['PATCH', '/repos/biugle/gitgt/releases/481061096'],
      ['DELETE', '/repos/biugle/gitgt/releases/assets/801'],
    ],
  )
  assert.equal(requests[0].body.tag_name, 'v0.1.10')
  assert.equal(requests[0].body.target_commitish, 'a'.repeat(40))
  assert.equal(requests[0].body.body, 'Release notes')
  assert.equal(requests[1].body.make_latest, 'true')
  assert.equal(
    requests.every(({ options }) => options.headers.Authorization === 'Bearer test-token'),
    true,
  )
  assert.equal(
    requests.some(({ options }) => options.method === 'GET'),
    false,
  )
})

test('treats only a tag lookup 404 as a missing release', async () => {
  const missing = new GitHubReleaseApi({
    environment: { GITHUB_REPOSITORY: 'biugle/gitgt', GITHUB_TOKEN: 'test-token' },
    fetchImpl: async () => apiResponse({ message: 'Not Found' }, 404),
  })
  assert.deepEqual(await missing.getRelease('v0.1.10'), { release: null })

  const api = new GitHubReleaseApi({
    environment: {
      GITHUB_REPOSITORY: 'biugle/gitgt',
      GITHUB_TOKEN: 'do-not-print-this-token',
    },
    fetchImpl: async () => apiResponse({ message: 'Resource not accessible by integration' }, 403),
  })

  await assert.rejects(api.getRelease('v0.1.10'), (error) => {
    assert.match(error.message, /HTTP 403/)
    assert.match(error.message, /Resource not accessible by integration/)
    assert.doesNotMatch(error.message, /do-not-print-this-token/)
    assert.equal(error.status, 403)
    return true
  })
})

test('bounds release API responses before parsing them', async () => {
  const api = new GitHubReleaseApi({
    environment: { GITHUB_REPOSITORY: 'biugle/gitgt', GITHUB_TOKEN: 'test-token' },
    fetchImpl: async () => new Response('x'.repeat(2 * 1024 * 1024 + 1)),
  })
  await assert.rejects(api.getRelease('v0.1.10'), /exceeded the response size limit/)
})

test('clears a draft only after its tag record and asset identities are verified', async () => {
  const deleted = []
  const assets = [
    { id: 801, name: 'old-one.zip', size: 10 },
    { id: 802, name: 'old-two.zip', size: 20 },
    { id: 803, name: 'old-three.zip', size: 30 },
  ]
  const api = {
    listReleaseAssets: async () => ({ release: draft, nodes: assets }),
    getRelease: async () => ({ release: draft }),
    deleteReleaseAsset: async (id) => deleted.push(id),
  }

  assert.equal(
    await clearDraftAssets(api, { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId }),
    3,
  )
  assert.deepEqual(deleted, [801, 802, 803])
  assert.equal(MAX_DRAFT_ASSETS, 1000)
})

test('refuses a published, changed, oversized, or malformed draft before deleting assets', async () => {
  const deleted = []
  const asset = { id: 801, name: 'old.zip', size: 1 }
  const apiFor = (release, nodes = [asset]) => ({
    listReleaseAssets: async () => ({ release, nodes }),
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
        listReleaseAssets: async () => ({
          release: draft,
          nodes: [asset, { id: 802, name: 'two.zip', size: 2 }],
        }),
        getRelease: async () => ({ release: draft }),
        deleteReleaseAsset: async (id) => deleted.push(id),
      },
      { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId, maximum: 1 },
    ),
    /more than 1/,
  )
  await assert.rejects(
    clearDraftAssets(
      {
        listReleaseAssets: async () => ({ release: draft, nodes: [asset] }),
        getRelease: async () => ({
          release: { ...draft, id: draft.id + 1, databaseId: draft.databaseId + 1 },
        }),
        deleteReleaseAsset: async (id) => deleted.push(id),
      },
      { tag: 'v0.1.10', expectedDatabaseId: draft.databaseId },
    ),
    /expected unpublished draft/,
  )
  await assert.rejects(
    clearDraftAssets(
      {
        listReleaseAssets: async () => ({
          release: draft,
          nodes: [{ id: 801 }],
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
    getRelease: async () => ({ release: currentRelease }),
    createRelease: async (input) => {
      created++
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

test('tag preparation recovers a concurrent release-create conflict only after rechecking the tag', async () => {
  let currentRelease = null
  let createAttempts = 0
  let updateInput
  const api = {
    getRelease: async () => ({ release: currentRelease }),
    createRelease: async () => {
      createAttempts++
      currentRelease = draft
      const error = new Error('Release already exists')
      error.status = 422
      throw error
    },
    updateRelease: async (input) => {
      updateInput = input
      return draft
    },
    listReleaseAssets: async () => ({ release: draft, nodes: [] }),
    deleteReleaseAsset: async () => assert.fail('No assets should be deleted'),
  }

  const result = await prepareDraftRelease(api, {
    tag: 'v0.1.10',
    version: '0.1.10',
    sourceSha: 'a'.repeat(40),
    notes: 'Release notes',
    recovery: false,
  })

  assert.equal(createAttempts, 1)
  assert.equal(updateInput.targetCommitish, 'a'.repeat(40))
  assert.equal(result.release.databaseId, draft.databaseId)
})

test('publishes only a verified draft through REST and selects the latest stable version', async () => {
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

test('upload retries clear REST-identified assets and reject duplicate asset names', async () => {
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
        nodes: [{ id: 901, name: 'stale.zip', size: 3 }],
      }),
      deleteReleaseAsset: async (id) => deleted.push(id),
      uploadAsset: async (_databaseId, path, uploadUrl) => {
        assert.equal(uploadUrl, release.uploadUrl)
        uploaded.push(basename(path))
      },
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
    assert.deepEqual(deleted, [901])
    assert.deepEqual(uploaded, ['one.zip', 'only.zip'])
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
