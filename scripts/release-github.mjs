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
const RESPONSE_LIMIT = 64 * 1024
const API_RESPONSE_LIMIT = 2 * 1024 * 1024
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000
const API_VERSION = '2022-11-28'

export function githubApiBaseUrl(environment = process.env) {
  const api = new URL(environment.GITHUB_API_URL || 'https://api.github.com')
  if (api.protocol !== 'https:' || api.username || api.password)
    throw new Error('GITHUB_API_URL must be an HTTPS URL without credentials')
  api.pathname = api.pathname.replace(/\/+$/, '') + '/'
  api.search = ''
  api.hash = ''
  return api
}

function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ' + name)
  return value
}

function normalizeRelease(release) {
  if (
    !release ||
    !Number.isSafeInteger(release.id) ||
    release.id < 1 ||
    typeof release.tag_name !== 'string' ||
    typeof release.draft !== 'boolean' ||
    typeof release.prerelease !== 'boolean' ||
    typeof release.upload_url !== 'string' ||
    !release.upload_url.trim() ||
    !Array.isArray(release.assets)
  )
    throw new Error('GitHub returned an invalid release record')

  const assets = release.assets.map((asset) => {
    if (
      !asset ||
      !Number.isSafeInteger(asset.id) ||
      asset.id < 1 ||
      typeof asset.name !== 'string' ||
      !Number.isSafeInteger(asset.size) ||
      asset.size < 0
    )
      throw new Error('GitHub returned an invalid release asset record')
    return { id: asset.id, name: asset.name, size: asset.size }
  })

  return {
    id: release.id,
    databaseId: release.id,
    tagName: release.tag_name,
    isDraft: release.draft,
    isPrerelease: release.prerelease,
    uploadUrl: release.upload_url,
    assets,
  }
}

function responseError(method, path, response, payload) {
  const detail =
    (payload && typeof payload.message === 'string' && payload.message) ||
    response.statusText ||
    'unknown error'
  const error = new Error(
    'GitHub API ' + method + ' ' + path + ' failed (HTTP ' + response.status + '): ' + detail,
  )
  error.status = response.status
  return error
}

class ApiResponseLimitError extends Error {}

async function readBoundedResponse(response, method, path) {
  const reader = response.body?.getReader()
  if (!reader) return ''

  const chunks = []
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > API_RESPONSE_LIMIT) {
        try {
          await reader.cancel()
        } catch {
          // The size limit still provides the actionable failure.
        }
        throw new ApiResponseLimitError(
          'GitHub API ' + method + ' ' + path + ' exceeded the response size limit',
        )
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks, bytes).toString('utf8')
}

async function parseApiResponse(
  response,
  method,
  path,
  { allowNotFound = false, allowEmpty = false } = {},
) {
  let text
  try {
    text = await readBoundedResponse(response, method, path)
  } catch (error) {
    if (error instanceof ApiResponseLimitError) throw error
    throw new Error('GitHub API ' + method + ' ' + path + ' returned an unreadable response')
  }

  let payload = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      if (response.ok)
        throw new Error('GitHub API ' + method + ' ' + path + ' returned a non-JSON response')
    }
  }

  if (allowNotFound && response.status === 404) return null
  if (!response.ok) throw responseError(method, path, response, payload)
  if (!text && allowEmpty) return null
  if (!payload || typeof payload !== 'object')
    throw new Error('GitHub API ' + method + ' ' + path + ' returned an empty response')
  return payload
}

function repositoryIdentity({ owner, repository }) {
  if (
    typeof owner !== 'string' ||
    !/^[A-Za-z0-9_.-]+$/.test(owner) ||
    typeof repository !== 'string' ||
    !/^[A-Za-z0-9_.-]+$/.test(repository)
  )
    throw new Error('Invalid GitHub repository identity')
}

export function releaseAssetUploadUrl({
  serverUrl,
  owner,
  repository,
  databaseId,
  name,
  uploadUrl,
}) {
  repositoryIdentity({ owner, repository })
  if (!Number.isSafeInteger(databaseId) || databaseId < 1)
    throw new Error('Invalid draft release database ID')
  if (typeof name !== 'string' || !name || basename(name) !== name || name === '.' || name === '..')
    throw new Error('Invalid release asset name')

  const server = new URL(serverUrl || 'https://github.com')
  const isPublicGitHub = server.hostname === 'github.com'
  const uploadPrefix = isPublicGitHub ? '' : '/api/uploads'
  const expectedPath =
    uploadPrefix + '/repos/' + owner + '/' + repository + '/releases/' + databaseId + '/assets'
  let url

  if (uploadUrl) {
    if (typeof uploadUrl !== 'string')
      throw new Error('Invalid GitHub release asset upload URL template')
    const templateStart = uploadUrl.indexOf('{?')
    if (templateStart !== -1 && !uploadUrl.endsWith('{?name,label}'))
      throw new Error('Invalid GitHub release asset upload URL template')
    const baseUrl = templateStart === -1 ? uploadUrl : uploadUrl.slice(0, templateStart)
    if (baseUrl.includes('{') || baseUrl.includes('}'))
      throw new Error('Invalid GitHub release asset upload URL template')
    url = new URL(baseUrl)
  } else {
    url = isPublicGitHub ? new URL('https://uploads.github.com') : new URL(server.origin)
    url.pathname = expectedPath
  }

  const expectedHost = isPublicGitHub ? 'uploads.github.com' : server.host
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    url.host !== expectedHost ||
    url.pathname !== expectedPath
  )
    throw new Error('GitHub returned an unexpected release asset upload URL')

  url.search = ''
  url.hash = ''
  url.searchParams.set('name', name)
  return url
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
    repositoryIdentity(this)
    this.repositoryPath =
      'repos/' + encodeURIComponent(this.owner) + '/' + encodeURIComponent(this.repository)
    this.token = token
    this.serverUrl = environment.GITHUB_SERVER_URL || 'https://github.com'
    this.apiBaseUrl = githubApiBaseUrl(environment)
    this.fetchImpl = fetchImpl
  }

  async request(method, path, { body, allowNotFound = false, allowEmpty = false } = {}) {
    const endpoint = new URL(path, this.apiBaseUrl)
    const response = await this.fetchImpl(endpoint, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + this.token,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        'X-GitHub-Api-Version': API_VERSION,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    })
    return parseApiResponse(response, method, endpoint.pathname, { allowNotFound, allowEmpty })
  }

  async getRelease(tag) {
    if (typeof tag !== 'string' || !tag.trim()) throw new Error('A release tag is required')
    const path = this.repositoryPath + '/releases/tags/' + encodeURIComponent(tag)
    const release = await this.request('GET', path, { allowNotFound: true })
    return { release: release ? normalizeRelease(release) : null }
  }

  async listReleaseAssets(tag, after) {
    if (after) throw new Error('Release assets are returned with the tag-scoped release record')
    const { release } = await this.getRelease(tag)
    if (!release) throw new Error('No GitHub release exists for ' + tag)
    return { release, nodes: release.assets }
  }

  async createRelease(input) {
    const release = await this.request('POST', this.repositoryPath + '/releases', {
      body: {
        tag_name: input.tagName,
        target_commitish: input.targetCommitish,
        name: input.name,
        body: input.description,
        draft: input.draft,
        prerelease: input.prerelease,
      },
    })
    return normalizeRelease(release)
  }

  async updateRelease(input) {
    const releaseId = positiveInteger(input.releaseId, 'release ID')
    const body = {}
    if (input.tagName !== undefined) body.tag_name = input.tagName
    if (input.targetCommitish !== undefined) body.target_commitish = input.targetCommitish
    if (input.name !== undefined) body.name = input.name
    if (input.description !== undefined) body.body = input.description
    if (input.draft !== undefined) body.draft = input.draft
    if (input.prerelease !== undefined) body.prerelease = input.prerelease
    if (input.makeLatest !== undefined) body.make_latest = input.makeLatest ? 'true' : 'false'
    const release = await this.request('PATCH', this.repositoryPath + '/releases/' + releaseId, {
      body,
    })
    return normalizeRelease(release)
  }

  async deleteReleaseAsset(assetId) {
    const id = positiveInteger(assetId, 'release asset ID')
    await this.request('DELETE', this.repositoryPath + '/releases/assets/' + id, {
      allowEmpty: true,
    })
  }

  async uploadAsset(databaseId, filePath, uploadUrl) {
    const details = statSync(filePath)
    const name = basename(filePath)
    const url = releaseAssetUploadUrl({
      serverUrl: this.serverUrl,
      owner: this.owner,
      repository: this.repository,
      databaseId,
      name,
      uploadUrl,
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
    !Number.isSafeInteger(release.id) ||
    release.id < 1 ||
    !Number.isSafeInteger(release.databaseId) ||
    release.databaseId < 1 ||
    release.databaseId !== release.id ||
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

  const page = await api.listReleaseAssets(tag)
  if (!page) throw new Error('GitHub returned an invalid release asset list')
  const release = assertDraftRelease(page.release, tag, expectedDatabaseId)
  if (!Array.isArray(page.nodes)) throw new Error('GitHub returned an invalid release asset list')
  if (page.nodes.length > maximum)
    throw new Error('Refusing to process more than ' + maximum + ' release assets')
  const assetIds = new Set()
  for (const asset of page.nodes) {
    if (
      !asset ||
      !Number.isSafeInteger(asset.id) ||
      asset.id < 1 ||
      typeof asset.name !== 'string' ||
      !asset.name.trim() ||
      assetIds.has(asset.id)
    )
      throw new Error('GitHub returned a malformed release asset')
    assetIds.add(asset.id)
  }

  const current = await api.getRelease(tag)
  assertDraftRelease(current.release, tag, expectedDatabaseId)
  if (current.release.id !== release.id)
    throw new Error('The selected draft changed before asset cleanup')

  for (const asset of page.nodes) await api.deleteReleaseAsset(asset.id)
  return page.nodes.length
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
    try {
      release = await api.createRelease({
        tagName: tag,
        targetCommitish: sourceSha,
        name: tag,
        description: notes,
        draft: true,
        prerelease: version.includes('-'),
      })
    } catch (error) {
      if (!error || error.status !== 422) throw error
      release = (await api.getRelease(tag)).release
      if (!release) throw error
    }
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
  for (const file of files) await api.uploadAsset(release.databaseId, file.path, release.uploadUrl)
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
