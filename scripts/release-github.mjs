import {
  appendFileSync,
  createReadStream,
  lstatSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validVersion } from './versions.mjs'

export const MAX_DRAFT_ASSETS = 1000
const PAGE_SIZE = 100
const RESPONSE_LIMIT = 64 * 1024
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000
const API_VERSION = '2022-11-28'

const RELEASE_QUERY = [
  'query($owner: String!, $name: String!, $tagName: String!) {',
  '  repository(owner: $owner, name: $name) {',
  '    id',
  '    release(tagName: $tagName) {',
  '      id databaseId tagName isDraft isPrerelease',
  '    }',
  '  }',
  '}',
].join('\n')

const RELEASE_ASSETS_QUERY = [
  'query($owner: String!, $name: String!, $tagName: String!, $after: String) {',
  '  repository(owner: $owner, name: $name) {',
  '    release(tagName: $tagName) {',
  '      id databaseId tagName isDraft',
  '      releaseAssets(first: ' + PAGE_SIZE + ', after: $after) {',
  '        nodes { id name }',
  '        pageInfo { hasNextPage endCursor }',
  '      }',
  '    }',
  '  }',
  '}',
].join('\n')

const CREATE_RELEASE_MUTATION = [
  'mutation($input: CreateReleaseInput!) {',
  '  createRelease(input: $input) {',
  '    release { id databaseId tagName isDraft isPrerelease }',
  '  }',
  '}',
].join('\n')

const UPDATE_RELEASE_MUTATION = [
  'mutation($input: UpdateReleaseInput!) {',
  '  updateRelease(input: $input) {',
  '    release { id databaseId tagName isDraft isPrerelease }',
  '  }',
  '}',
].join('\n')

const DELETE_RELEASE_ASSET_MUTATION = [
  'mutation($assetId: ID!) {',
  '  deleteReleaseAsset(input: { releaseAssetId: $assetId }) {',
  '    clientMutationId',
  '  }',
  '}',
].join('\n')

export function graphQLEndpoint(environment = process.env) {
  const api = new URL(environment.GITHUB_API_URL || 'https://api.github.com')
  const path = api.pathname.replace(/\/+$/, '')

  if (api.hostname === 'api.github.com') {
    api.pathname = '/graphql'
  } else if (/\/api\/v3$/i.test(path)) {
    api.pathname = path.replace(/\/api\/v3$/i, '/api/graphql')
  } else {
    api.pathname = (path + '/graphql').replace(/^\/\//, '/')
  }

  api.search = ''
  api.hash = ''
  return api
}

export function releaseAssetUploadUrl({ serverUrl, owner, repository, databaseId, name }) {
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repository))
    throw new Error('Invalid GitHub repository identity')
  if (!Number.isSafeInteger(databaseId) || databaseId < 1)
    throw new Error('Invalid draft release database ID')
  if (!name || basename(name) !== name || name === '.' || name === '..')
    throw new Error('Invalid release asset name')

  const server = new URL(serverUrl || 'https://github.com')
  const isPublicGitHub = server.hostname === 'github.com'
  const url = isPublicGitHub ? new URL('https://uploads.github.com') : new URL(server.origin)
  const uploadPrefix = isPublicGitHub ? '' : '/api/uploads'
  url.pathname =
    uploadPrefix + '/repos/' + owner + '/' + repository + '/releases/' + databaseId + '/assets'
  url.searchParams.set('name', name)
  return url
}

function graphQLErrorMessage(payload) {
  const messages = Array.isArray(payload && payload.errors)
    ? payload.errors.map((error) => error && error.message).filter(Boolean)
    : []
  return messages.join('; ')
}

export class GitHubReleaseApi {
  constructor({ environment = process.env, fetchImpl = globalThis.fetch } = {}) {
    const identity = (environment.GITHUB_REPOSITORY || '').split('/')
    if (
      identity.length !== 2 ||
      !/^[A-Za-z0-9_.-]+$/.test(identity[0]) ||
      !/^[A-Za-z0-9_.-]+$/.test(identity[1])
    )
      throw new Error('GITHUB_REPOSITORY must be an owner/repository pair')

    const token = environment.GITHUB_TOKEN || environment.GH_TOKEN
    if (!token) throw new Error('GITHUB_TOKEN is required for release operations')
    if (typeof fetchImpl !== 'function') throw new Error('Node.js fetch is unavailable')

    this.owner = identity[0]
    this.repository = identity[1]
    this.token = token
    this.serverUrl = environment.GITHUB_SERVER_URL || 'https://github.com'
    this.endpoint = graphQLEndpoint(environment)
    this.fetchImpl = fetchImpl
  }

  async graphql(query, variables) {
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + this.token,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': API_VERSION,
      },
      body: JSON.stringify({ query, variables }),
    })

    let payload
    try {
      payload = await response.json()
    } catch {
      throw new Error('GitHub GraphQL returned a non-JSON response (HTTP ' + response.status + ')')
    }

    const detail = graphQLErrorMessage(payload) || (payload && payload.message) || ''
    if (!response.ok || detail)
      throw new Error(
        'GitHub GraphQL request failed (HTTP ' +
          response.status +
          ')' +
          (detail ? ': ' + detail : ''),
      )
    if (!payload || !payload.data) throw new Error('GitHub GraphQL response did not contain data')
    return payload.data
  }

  async getRelease(tag) {
    const data = await this.graphql(RELEASE_QUERY, {
      owner: this.owner,
      name: this.repository,
      tagName: tag,
    })
    const repository = data.repository
    if (!repository || !repository.id)
      throw new Error('GitHub did not return the configured repository')
    return { repositoryId: repository.id, release: repository.release || null }
  }

  async listReleaseAssets(tag, after) {
    const data = await this.graphql(RELEASE_ASSETS_QUERY, {
      owner: this.owner,
      name: this.repository,
      tagName: tag,
      after: after || null,
    })
    const release = data.repository && data.repository.release
    if (!release) throw new Error('No GitHub release exists for ' + tag)
    const connection = release.releaseAssets
    if (!Array.isArray(connection && connection.nodes) || !connection.pageInfo)
      throw new Error('GitHub returned an invalid release asset page')
    return { release, nodes: connection.nodes, pageInfo: connection.pageInfo }
  }

  async createRelease(input) {
    const data = await this.graphql(CREATE_RELEASE_MUTATION, { input })
    const release = data.createRelease && data.createRelease.release
    if (!release) throw new Error('GitHub did not create the release draft')
    return release
  }

  async updateRelease(input) {
    const data = await this.graphql(UPDATE_RELEASE_MUTATION, { input })
    const release = data.updateRelease && data.updateRelease.release
    if (!release) throw new Error('GitHub did not update the release')
    return release
  }

  async deleteReleaseAsset(assetId) {
    const data = await this.graphql(DELETE_RELEASE_ASSET_MUTATION, { assetId })
    if (!data.deleteReleaseAsset) throw new Error('GitHub did not delete the stale release asset')
  }

  async uploadAsset(databaseId, filePath) {
    const details = statSync(filePath)
    const name = basename(filePath)
    const url = releaseAssetUploadUrl({
      serverUrl: this.serverUrl,
      owner: this.owner,
      repository: this.repository,
      databaseId,
      name,
    })
    return uploadReleaseAsset({
      url,
      token: this.token,
      filePath,
      expectedName: name,
      expectedSize: details.size,
    })
  }
}

export function assertDraftRelease(release, tag, expectedDatabaseId) {
  if (
    !release ||
    release.tagName !== tag ||
    release.isDraft !== true ||
    !Number.isSafeInteger(release.databaseId) ||
    release.databaseId < 1 ||
    !release.id ||
    (expectedDatabaseId !== undefined && release.databaseId !== expectedDatabaseId)
  )
    throw new Error('The selected tag no longer points to the expected unpublished draft')
  return release
}

export async function clearDraftAssets(
  api,
  { tag, expectedDatabaseId, maximum = MAX_DRAFT_ASSETS },
) {
  if (!Number.isSafeInteger(maximum) || maximum < 0)
    throw new Error('Invalid release asset processing bound')

  const assets = []
  let after
  let expectedNodeId
  while (true) {
    const page = await api.listReleaseAssets(tag, after)
    const release = assertDraftRelease(page.release, tag, expectedDatabaseId)
    if (expectedNodeId && release.id !== expectedNodeId)
      throw new Error('The selected draft changed while reading its assets')
    expectedNodeId = release.id

    for (const asset of page.nodes) {
      if (!asset || !asset.id || typeof asset.name !== 'string')
        throw new Error('GitHub returned a malformed release asset')
      assets.push(asset)
      if (assets.length > maximum)
        throw new Error('Refusing to process more than ' + maximum + ' release assets')
    }

    if (page.pageInfo.hasNextPage !== true) break
    const cursor = page.pageInfo.endCursor
    if (!cursor || cursor === after)
      throw new Error('GitHub returned a paginated release asset page without a new cursor')
    after = cursor
  }

  const current = await api.getRelease(tag)
  assertDraftRelease(current.release, tag, expectedDatabaseId)
  if (current.release.id !== expectedNodeId)
    throw new Error('The selected draft changed before asset cleanup')

  for (const asset of assets) await api.deleteReleaseAsset(asset.id)
  return assets.length
}

export async function prepareDraftRelease(api, { tag, version, sourceSha, notes, recovery }) {
  if (!validVersion(version) || tag !== 'v' + version)
    throw new Error('Release tag and semantic version do not match')
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sourceSha))
    throw new Error('The release source must be a full Git commit SHA')
  if (!notes.trim()) throw new Error('Release notes are empty')

  const current = await api.getRelease(tag)
  let release = current.release
  if (recovery && !release)
    throw new Error(
      'Manual recovery requires an existing unpublished draft; it cannot create a release',
    )
  if (release && release.isDraft !== true)
    throw new Error('This version is already published; use a new tag')

  if (!release) {
    release = await api.createRelease({
      repositoryId: current.repositoryId,
      tagName: tag,
      targetCommitish: sourceSha,
      name: tag,
      description: notes,
      draft: true,
      prerelease: version.includes('-'),
    })
  }
  assertDraftRelease(release, tag)
  const databaseId = release.databaseId
  const updated = await api.updateRelease({
    releaseId: release.id,
    tagName: tag,
    targetCommitish: sourceSha,
    name: tag,
    description: notes,
    draft: true,
    prerelease: version.includes('-'),
  })
  assertDraftRelease(updated, tag, databaseId)

  const removedAssets = await clearDraftAssets(api, { tag, expectedDatabaseId: databaseId })
  return { release: updated, removedAssets }
}

export function resolveUploadPaths(inputs) {
  if (!Array.isArray(inputs) || inputs.length === 0)
    throw new Error('No release assets were supplied for upload')

  const files = []
  for (const input of inputs) {
    if (typeof input !== 'string' || !input.trim())
      throw new Error('Release asset paths must be nonempty strings')
    const path = resolve(input)
    const details = lstatSync(path)
    if (details.isSymbolicLink())
      throw new Error('Release asset cannot be a symbolic link: ' + input)
    if (details.isDirectory()) {
      for (const entry of readdirSync(path).sort()) {
        const child = resolve(path, entry)
        const childDetails = lstatSync(child)
        if (childDetails.isSymbolicLink() || !childDetails.isFile())
          throw new Error('Release asset directory contains a non-file entry: ' + entry)
        files.push({ path: child, name: basename(child), size: childDetails.size })
      }
    } else if (details.isFile()) {
      files.push({ path, name: basename(path), size: details.size })
    } else {
      throw new Error('Release asset is not a regular file: ' + input)
    }
  }

  const names = new Set()
  for (const file of files) {
    if (
      !file.name ||
      file.name.startsWith('.') ||
      file.name === '..' ||
      !file.size ||
      names.has(file.name)
    )
      throw new Error('Invalid, empty, or duplicate release asset: ' + file.name)
    names.add(file.name)
  }
  if (files.length === 0) throw new Error('No release asset files were found')
  return files
}

export async function uploadDraftAssets(api, { tag, inputs }) {
  const files = resolveUploadPaths(inputs)
  const { release } = await api.getRelease(tag)
  assertDraftRelease(release, tag)

  await clearDraftAssets(api, { tag, expectedDatabaseId: release.databaseId })
  for (const file of files) await api.uploadAsset(release.databaseId, file.path)
  return files.map(({ name }) => name)
}

export async function publishDraftRelease(api, { tag, version, notes, makeLatest = false }) {
  if (!validVersion(version) || tag !== 'v' + version)
    throw new Error('Release tag and semantic version do not match')
  if (!notes.trim()) throw new Error('Release notes are empty')
  if (typeof makeLatest !== 'boolean' || (version.includes('-') && makeLatest))
    throw new Error('Prereleases cannot be selected as the latest stable release')

  const current = await api.getRelease(tag)
  const release = assertDraftRelease(current.release, tag)
  const updated = await api.updateRelease({
    releaseId: release.id,
    tagName: tag,
    description: notes,
    draft: false,
    prerelease: version.includes('-'),
    makeLatest,
  })
  if (
    !updated ||
    updated.id !== release.id ||
    updated.databaseId !== release.databaseId ||
    updated.tagName !== tag ||
    updated.isDraft !== false ||
    updated.isPrerelease !== version.includes('-')
  )
    throw new Error('GitHub returned an unexpected release state after publication')
  return updated
}

export function uploadReleaseAsset({
  url,
  token,
  filePath,
  expectedName,
  expectedSize,
  timeoutMs = UPLOAD_TIMEOUT_MS,
}) {
  if (!token) return Promise.reject(new Error('GITHUB_TOKEN is required for release asset upload'))
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 1)
    return Promise.reject(new Error('Release asset is empty or too large: ' + expectedName))

  const endpoint = url instanceof URL ? url : new URL(url)
  const transport = endpoint.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolveUpload, rejectUpload) => {
    const input = createReadStream(filePath)
    const request = transport(
      endpoint,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'Content-Length': expectedSize,
          'Content-Type': 'application/octet-stream',
          'X-GitHub-Api-Version': API_VERSION,
        },
      },
      (response) => {
        const chunks = []
        let responseBytes = 0
        response.on('data', (chunk) => {
          responseBytes += chunk.length
          if (responseBytes <= RESPONSE_LIMIT) chunks.push(chunk.subarray(0, RESPONSE_LIMIT))
        })
        response.on('end', () => {
          let result = {}
          try {
            result = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch {
            // The status code below still provides the actionable failure.
          }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            rejectUpload(
              new Error(
                'GitHub release asset upload failed (HTTP ' +
                  response.statusCode +
                  '): ' +
                  (result.message || response.statusMessage || 'unknown error'),
              ),
            )
            return
          }
          if (result.name !== expectedName || result.size !== expectedSize) {
            rejectUpload(new Error('GitHub did not confirm the uploaded asset: ' + expectedName))
            return
          }
          resolveUpload(result)
        })
        response.on('error', rejectUpload)
      },
    )

    request.setTimeout(timeoutMs, () =>
      request.destroy(new Error('GitHub release asset upload timed out: ' + expectedName)),
    )
    request.on('error', (error) => {
      input.destroy()
      rejectUpload(error)
    })
    input.on('error', (error) => request.destroy(error))
    input.pipe(request)
  })
}

function parseBoolean(value, name) {
  if (value === 'true') return true
  if (value === 'false') return false
  throw new Error(name + ' must be true or false')
}

async function runCommand() {
  const [command, ...arguments_] = process.argv.slice(2)
  const api = new GitHubReleaseApi()

  if (command === 'prepare') {
    const tag = process.env.RELEASE_TAG || ''
    const version = tag.replace(/^v/, '')
    const sourceSha = process.env.SOURCE_SHA || ''
    const notes = readFileSync(process.env.RELEASE_NOTES_PATH || 'release-notes.md', 'utf8')
    const result = await prepareDraftRelease(api, {
      tag,
      version,
      sourceSha,
      notes,
      recovery: process.env.GITHUB_EVENT_NAME === 'workflow_dispatch',
    })
    if (!process.env.GITHUB_OUTPUT)
      throw new Error('GITHUB_OUTPUT is required in release preparation')
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      'version=' + version + '\ntag=' + tag + '\nsource_sha=' + sourceSha + '\n',
    )
    console.log(
      'Prepared unpublished ' +
        tag +
        ' draft and removed ' +
        result.removedAssets +
        ' stale asset(s)',
    )
    return
  }

  if (command === 'upload-assets') {
    const tag = process.env.RELEASE_TAG || ''
    const uploaded = await uploadDraftAssets(api, { tag, inputs: arguments_ })
    console.log('Uploaded ' + uploaded.length + ' release asset(s): ' + uploaded.join(', '))
    return
  }

  if (command === 'publish') {
    const tag = process.env.RELEASE_TAG || ''
    const version = process.env.VERSION || tag.replace(/^v/, '')
    const notes = readFileSync(process.env.RELEASE_NOTES_PATH || 'release-notes.md', 'utf8')
    const result = await publishDraftRelease(api, {
      tag,
      version,
      notes,
      makeLatest: parseBoolean(process.env.MAKE_LATEST || 'false', 'MAKE_LATEST'),
    })
    console.log('Published ' + result.tagName)
    return
  }

  throw new Error('Expected release command: prepare, upload-assets, or publish')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCommand().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
