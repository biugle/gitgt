import { format } from 'prettier'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validVersion } from './versions.mjs'
import { developmentIdentity } from './build-profile.mjs'
import { isMain } from './is-main.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function validateConfig(config) {
  if (typeof config.name !== 'string' || !/^[A-Za-z][A-Za-z0-9 -]{0,47}$/.test(config.name))
    throw new Error('name: use a short ASCII product name')
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(config.identifier))
    throw new Error('identifier: expected a reverse-DNS identifier')
  if (config.development) developmentIdentity(config)
  if (!validVersion(config.version)) throw new Error('version: expected a semantic version')
  if (config.repository && !/^[\w.-]+\/[\w.-]+$/.test(config.repository))
    throw new Error('repository: expected owner/repo')
  if (!/^[\w.-]+\/[\w.-]+$/.test(config.aoraRepository))
    throw new Error('aoraRepository: expected owner/repo')
  if (
    !config.window ||
    ['width', 'height', 'minWidth', 'minHeight'].some(
      (key) => !Number.isSafeInteger(config.window[key]) || config.window[key] < 320,
    )
  )
    throw new Error('window: invalid dimensions')
  if (
    config.window.minWidth > config.window.width ||
    config.window.minHeight > config.window.height
  )
    throw new Error('window: minimum exceeds initial size')
  if (config.updates?.endpoint) {
    const endpoint = new URL(config.updates.endpoint)
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password)
      throw new Error('updates: use a credential-free HTTPS endpoint')
  }
  if (
    config.updates?.enabled &&
    ((!config.repository && !config.updates.endpoint) || !config.updates.publicKey)
  )
    throw new Error('updates: repository and signing public key are required')
  for (const value of Object.values(config.budgets ?? {}))
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('budgets: invalid byte limit')
  if (
    !Number.isSafeInteger(config.preferences?.maxBytes) ||
    config.preferences.maxBytes < 1024 ||
    config.preferences.maxBytes > 1048576
  )
    throw new Error('preferences: invalid size limit')
  const retention = config.preferences.aiContextDays
  if (
    !Array.isArray(retention) ||
    !retention.length ||
    retention.some((days) => !Number.isSafeInteger(days) || days < 1 || days > 30) ||
    !retention.includes(config.preferences.defaultAiContextDays)
  )
    throw new Error('preferences: invalid AI context retention')
  const appearance = config.appearance
  if (
    !appearance ||
    !appearance.fontFamilies?.length ||
    appearance.fontFamilies.some(
      (font) =>
        typeof font.id !== 'string' || typeof font.family !== 'string' || !font.family.trim(),
    ) ||
    new Set(appearance.fontFamilies.map((font) => font.id)).size !==
      appearance.fontFamilies.length ||
    !appearance.fontFamilies.some((font) => font.id === appearance.defaultFontFamily) ||
    !appearance.fontFamilies.some((font) => font.id === 'system') ||
    !appearance.fontSizes?.includes(appearance.defaultFontSize) ||
    appearance.fontSizes.some((size) => !Number.isSafeInteger(size) || size < 10 || size > 24) ||
    !appearance.uiFontSizes?.includes(appearance.defaultUiFontSize) ||
    appearance.uiFontSizes.some((size) => !Number.isSafeInteger(size) || size < 11 || size > 16) ||
    !appearance.fontWeights?.length ||
    !appearance.fontWeights.includes(400) ||
    appearance.fontWeights.some(
      (weight) => !Number.isSafeInteger(weight) || weight < 100 || weight > 900,
    )
  )
    throw new Error('appearance: invalid typography configuration')
  return config
}
async function write(path, value) {
  const destination = resolve(root, path)
  const content =
    typeof value === 'string'
      ? value
      : await format(JSON.stringify(value), {
          filepath: destination,
          ...JSON.parse(readFileSync(resolve(root, '.prettierrc.json'), 'utf8')),
        })
  if (readFileSync(destination, 'utf8') === content) return
  writeFileSync(destination + '.tmp', content)
  renameSync(destination + '.tmp', destination)
}
// Linux installers have no signed update feed. Keep signing and updater metadata
// for the existing publication targets independent of that host.
export function bundleSettings(platform, signedUpdates) {
  if (platform === 'linux')
    return {
      targets: ['deb', 'appimage'],
      createUpdaterArtifacts: false,
      linux: { deb: { depends: ['libwebkit2gtk-4.1-0', 'libgtk-3-0', 'git', 'xdg-utils'] } },
    }
  return {
    targets: platform === 'darwin' ? ['app', 'dmg'] : ['nsis'],
    createUpdaterArtifacts: signedUpdates,
  }
}

export async function configure(args = []) {
  const config = JSON.parse(readFileSync(resolve(root, 'app.config.json'), 'utf8'))
  for (let i = 0; i < args.length; i++) {
    const option = args[i]
    if (option === '--updates') {
      config.updates.enabled = true
      continue
    }
    const value = args[++i]
    if (!value) throw new Error(`Missing value for ${option}`)
    if (option === '--name') config.name = value
    else if (option === '--id') config.identifier = value
    else if (option === '--version') config.version = value.replace(/^v/, '')
    else if (option === '--repository') config.repository = value
    else if (option === '--updater-key') config.updates.publicKey = value
    else if (option === '--update-endpoint') config.updates.endpoint = value
    else throw new Error(`Unknown option: ${option}`)
  }
  validateConfig(config)
  await write('app.config.json', config)
  await write(
    'index.html',
    readFileSync(resolve(root, 'index.html'), 'utf8').replace(
      /<title>[^<]*<\/title>/,
      `<title>${config.name}</title>`,
    ),
  )
  await write(
    'index.html',
    readFileSync(resolve(root, 'index.html'), 'utf8').replace(
      /<meta name="gitgt-id" content="[^"]*"\s*\/>/,
      `<meta name="gitgt-id" content="${config.identifier}" />`,
    ),
  )
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
  pkg.version = config.version
  await write('package.json', pkg)
  const cargo = readFileSync(resolve(root, 'src-tauri/Cargo.toml'), 'utf8').replace(
    /(^\[package\][\s\S]*?^version = )"[^"]+"/m,
    `$1"${config.version}"`,
  )
  await write('src-tauri/Cargo.toml', cargo)
  const lockPath = resolve(root, 'src-tauri/Cargo.lock')
  try {
    await write(
      'src-tauri/Cargo.lock',
      readFileSync(lockPath, 'utf8').replace(
        /(^\[\[package\]\]\nname = "gitgt"\nversion = )"[^"]+"/m,
        `$1"${config.version}"`,
      ),
    )
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await write(
    'site/index.html',
    readFileSync(resolve(root, 'site/index.html'), 'utf8').replace(
      /<title>[^<]*<\/title>/,
      `<title>${config.name} — 轻量的跨平台 Git 客户端</title>`,
    ),
  )
  const mac = process.platform === 'darwin'
  const bundle = bundleSettings(process.platform, config.updates.enabled)
  const window = {
    label: 'main',
    title: config.name,
    ...config.window,
    center: true,
    resizable: true,
    decorations: mac,
    ...(process.platform === 'win32' ? { transparent: true, backgroundColor: '#00000000' } : {}),
    dragDropEnabled: true,
    ...(mac
      ? { titleBarStyle: 'Overlay', hiddenTitle: true, trafficLightPosition: { x: 16, y: 16 } }
      : {}),
  }
  const tauri = {
    $schema: 'https://schema.tauri.app/config/2',
    productName: config.name,
    version: config.version,
    identifier: config.identifier,
    build: {
      beforeDevCommand: 'pnpm dev',
      devUrl: 'http://localhost:1430',
      beforeBuildCommand: 'pnpm build',
      frontendDist: '../dist',
    },
    app: {
      windows: [window],
      security: {
        csp: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.gravatar.com; script-src 'self'; connect-src 'self' ipc: http://ipc.localhost",
      },
    },
    bundle: {
      active: true,
      ...bundle,
      icon: [
        'icons/32x32.png',
        'icons/128x128.png',
        'icons/128x128@2x.png',
        'icons/icon.icns',
        'icons/icon.ico',
      ],
      category: config.category || 'Utility',
      shortDescription: config.description,
      macOS: { minimumSystemVersion: '12.0' },
      windows: { nsis: { installMode: 'currentUser' } },
    },
    plugins: bundle.createUpdaterArtifacts
      ? {
          updater: {
            pubkey: config.updates.publicKey,
            endpoints: [
              config.updates.endpoint ||
                `https://github.com/${config.repository}/releases/latest/download/latest.json`,
            ],
          },
        }
      : {},
  }
  // Generated, host-specific native chrome; configure again after moving to another platform.
  await write('src-tauri/tauri.conf.json', tauri)
  console.log(
    `Configured ${config.name} ${config.version} (${process.platform}); signed updates ${bundle.createUpdaterArtifacts ? 'enabled' : 'off'}`,
  )
}
if (isMain(import.meta)) await configure(process.argv.slice(2))
