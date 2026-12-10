import { existsSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'

function versionParts(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? ''))
  return match ? match.slice(1).map(Number) : null
}

export function findMsvcLinkerDirectory({ platform, pathValue, vcToolsInstallDir }) {
  if (platform !== 'win32') return null

  const directories = String(pathValue ?? '')
    .split(delimiter)
    .filter(Boolean)
  const configuredToolchain = vcToolsInstallDir
    ? resolve(vcToolsInstallDir, 'bin', 'Hostx64', 'x64')
    : null

  for (const directory of [configuredToolchain, ...directories].filter(Boolean)) {
    const absoluteDirectory = resolve(directory)
    if (existsSync(resolve(absoluteDirectory, 'link.exe'))) return absoluteDirectory
  }
  return null
}

export function findWindowsSdkToolDirectory({ platform, windowsSdkDir, windowsSdkVersion }) {
  if (platform !== 'win32' || !windowsSdkDir) return null
  const version = /^(\d+(?:\.\d+)+)/.exec(String(windowsSdkVersion ?? '').trim())?.[1]
  if (!version) return null

  const directory = resolve(windowsSdkDir, 'bin', version, 'x64')
  return existsSync(resolve(directory, 'rc.exe')) ? directory : null
}

function compareVersions(left, right) {
  const a = versionParts(left)
  const b = versionParts(right)
  if (!a || !b) return null
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1
  }
  return 0
}

export function nativePreflightError({
  action,
  nodeVersion,
  nodeRange,
  packageManager,
  packageManagerUserAgent,
  platform,
  hasMsvcToolchain,
}) {
  if (action !== 'dev' && action !== 'build') return null

  const minimumNode = /^\s*>=\s*(\d+\.\d+\.\d+)\s*$/.exec(nodeRange ?? '')?.[1]
  if (!minimumNode)
    return 'Cannot determine the required Node.js version from package.json engines.node.'
  const nodeComparison = compareVersions(nodeVersion, minimumNode)
  if (nodeComparison === null || nodeComparison < 0)
    return `GitGT native ${action} requires Node.js ${minimumNode} or newer; found ${nodeVersion}.`

  const expectedPnpm = /^pnpm@(\d+\.\d+\.\d+)$/.exec(packageManager ?? '')?.[1]
  const actualPnpm = /(?:^|\s)pnpm\/(\d+\.\d+\.\d+)(?:\s|$)/.exec(
    packageManagerUserAgent ?? '',
  )?.[1]
  if (!expectedPnpm || !actualPnpm)
    return `Run native commands through the package manager declared in package.json (${packageManager ?? 'missing'}), for example pnpm app:${action}.`
  if (actualPnpm !== expectedPnpm)
    return `GitGT pins pnpm ${expectedPnpm}; this process is using pnpm ${actualPnpm}.`

  const packageManagerNode = /(?:^|\s)node\/v?(\d+\.\d+\.\d+)(?:\s|$)/.exec(
    packageManagerUserAgent,
  )?.[1]
  if (!packageManagerNode || compareVersions(packageManagerNode, nodeVersion) !== 0)
    return `The pnpm launcher and its Node.js scripts use different runtimes (${packageManagerNode ?? 'unknown'} vs ${nodeVersion}). Put one Node.js ${minimumNode}+ toolchain first on PATH before running pnpm app:${action}.`

  if (platform === 'win32' && !hasMsvcToolchain)
    return 'Windows native builds need the Visual Studio 2022 C++ x64 tools and Windows SDK. Run from an x64 Native Tools prompt or call VsDevCmd.bat -arch=x64; verify that VCToolsInstallDir, WindowsSdkDir, and the x64 MSVC linker are available.'

  return null
}
