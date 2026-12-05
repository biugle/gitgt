import { checkWorkflows } from './check-workflows.mjs'
import { readFileSync, existsSync } from 'node:fs'
import { validateConfig } from './configure.mjs'
checkWorkflows()
const config = validateConfig(JSON.parse(readFileSync('app.config.json', 'utf8')))
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const native = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8')
if (
  pkg.version !== config.version ||
  native.version !== config.version ||
  !cargo.includes(`version = "${config.version}"`)
)
  throw new Error('Run pnpm configure: version metadata drifted')
if (native.productName !== config.name || native.identifier !== config.identifier)
  throw new Error('Native branding drifted')
for (const path of native.bundle.icon)
  if (!existsSync('src-tauri/' + path)) throw new Error(`Missing icon: ${path}`)
const ico = readFileSync('src-tauri/icons/icon.ico')
const iconSizes = new Set(
  Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico[6 + index * 16] || 256),
)
if (
  ![16, 20, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 120, 128, 192, 256].every((size) =>
    iconSizes.has(size),
  )
)
  throw new Error('Windows ICO is missing high-DPI frames; regenerate Windows icons')
for (const path of [
  'README.md',
  'AGENTS.md',
  'DESIGN.md',
  'PRODUCT.md',
  'docs/architecture.md',
  'docs/releases.md',
  'docs/git.md',
  'docs/migration.md',
  'docs/performance.md',
  'CHANGELOG.md',
  'changes/unreleased.md',
])
  if (!existsSync(path)) throw new Error(`Missing project document: ${path}`)
if (!readFileSync('CHANGELOG.md', 'utf8').includes('## '))
  throw new Error('Keep a changelog record before committing/releasing')
if (Object.keys(pkg.dependencies).length > config.budgets.runtimeDependencyLimit)
  throw new Error(
    'Runtime dependency count exceeds the configured budget; review it before adding dependencies',
  )
const frontend = readFileSync('src/main.ts', 'utf8')
if (!existsSync('src/features/git/mount.tsx') && !existsSync('src/features/git/mount.ts'))
  throw new Error('The on-demand Git feature mount is missing')
const capabilities = JSON.parse(readFileSync('src-tauri/capabilities/default.json', 'utf8'))
if (!capabilities.permissions.includes('core:window:allow-destroy'))
  throw new Error('Native close-after-save requires the official window destroy permission')
if (/setInterval\(/.test(frontend))
  throw new Error('The minimal shell must not add constant polling')
console.log('Branding, version, icons, documentation, changelog and GitGT runtime contracts passed')
