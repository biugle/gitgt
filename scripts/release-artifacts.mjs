import { constants, copyFileSync, existsSync, lstatSync, mkdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function assertRegularArtifact(path, input) {
  const details = lstatSync(path)
  if (details.isSymbolicLink() || !details.isFile() || details.size === 0)
    throw new Error('Tauri release artifacts must be nonempty regular files: ' + input)
  return path
}

function assetName(path, target) {
  const signatureSuffix = '.app.tar.gz.sig'
  const archiveSuffix = '.app.tar.gz'
  const suffix = path.endsWith(signatureSuffix)
    ? signatureSuffix
    : path.endsWith(archiveSuffix)
      ? archiveSuffix
      : ''
  if (!suffix) return basename(path)

  const targetArch = target.split('-')[0]
  if (!targetArch) throw new Error('A target triple is required for the macOS updater archive')
  const actionArch =
    targetArch === 'x86_64' ? 'x64' : targetArch === 'arm64' ? 'aarch64' : targetArch
  return basename(path, suffix) + '_' + actionArch + suffix
}

export function stageReleaseArtifacts(
  artifactPaths,
  destination = 'release-assets',
  { target = '' } = {},
) {
  if (!Array.isArray(artifactPaths) || artifactPaths.length === 0)
    throw new Error('The Tauri build did not report any release artifacts')

  const filesByPath = new Map()
  for (const input of artifactPaths) {
    if (typeof input !== 'string' || !input.trim())
      throw new Error('Tauri returned an invalid release artifact path')
    const source = resolve(input)
    const details = lstatSync(source)
    if (details.isSymbolicLink())
      throw new Error('Tauri release artifacts cannot be symbolic links: ' + input)

    if (details.isDirectory()) {
      if (!source.endsWith('.app'))
        throw new Error('Tauri release artifacts must be files or a macOS app bundle: ' + input)

      // tauri-action reports artifactPaths before it removes the .app entry and finishes
      // packaging the updater archive. Stage only that archive and its signature.
      const archive = source + '.tar.gz'
      const signature = archive + '.sig'
      if (!existsSync(archive) || !existsSync(signature))
        throw new Error('The macOS app bundle is missing its signed updater archive: ' + input)
      filesByPath.set(archive, assertRegularArtifact(archive, archive))
      filesByPath.set(signature, assertRegularArtifact(signature, signature))
      continue
    }

    filesByPath.set(source, assertRegularArtifact(source, input))
  }

  if (filesByPath.size === 0)
    throw new Error('The Tauri build did not report any regular release artifacts')

  const names = new Set()
  const files = Array.from(filesByPath.values(), (source) => {
    const name = assetName(source, target)
    if (!name || name.startsWith('.') || name === '..' || names.has(name))
      throw new Error('Tauri returned an empty or duplicate release asset name: ' + name)
    names.add(name)
    return { source, name }
  })

  const outputDirectory = resolve(destination)
  mkdirSync(outputDirectory, { recursive: true })
  for (const file of files)
    copyFileSync(file.source, join(outputDirectory, file.name), constants.COPYFILE_EXCL)
  return files.map(({ name }) => name)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const artifactPaths = JSON.parse(process.argv[2] || 'null')
    const staged = stageReleaseArtifacts(artifactPaths, 'release-assets', {
      target: process.env.TARGET_TRIPLE || '',
    })
    console.log('Staged ' + staged.length + ' release asset(s): ' + staged.join(', '))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
