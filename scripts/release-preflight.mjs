import { isMain } from './is-main.mjs'
import { validVersion } from './versions.mjs'

export function decodeSigningText(value, kind) {
  const encoded = typeof value === 'string' ? value.trim() : ''
  if (!encoded || encoded.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw new Error(`Invalid updater ${kind} encoding`)
  const text = Buffer.from(encoded, 'base64').toString('utf8')
  const lines = text.trim().split(/\r?\n/)
  if (!lines[0]?.startsWith('untrusted comment:') || !/^[A-Za-z0-9+/]+={0,2}$/.test(lines[1] ?? ''))
    throw new Error(`Invalid updater ${kind} format`)
  const bytes = Buffer.from(lines[1], 'base64')
  if (
    bytes.length !== (kind === 'public key' ? 42 : 74) ||
    !['Ed', 'ED'].includes(bytes.subarray(0, 2).toString())
  )
    throw new Error(`Invalid updater ${kind} data`)
  return text
}

export function checkReleaseEnvironment(env, osSigning = false) {
  if (!osSigning) {
    if (!env.GITHUB_REF_NAME?.startsWith('v') || !validVersion(env.GITHUB_REF_NAME.slice(1)))
      throw new Error('Release requires a v-prefixed semantic version tag')
    if (!env.SIGNING_KEY) throw new Error('Configure TAURI_SIGNING_PRIVATE_KEY in Actions secrets')
    decodeSigningText(env.UPDATER_KEY, 'public key')
    return
  }
  const group = (names) => {
    const present = names.filter((name) => env[name])
    if (present.length && present.length !== names.length)
      throw new Error(`Complete the signing secret group: ${names.join(', ')}`)
    return present.length > 0
  }
  const apple = group(['APPLE_CERTIFICATE', 'APPLE_CERTIFICATE_PASSWORD', 'APPLE_SIGNING_IDENTITY'])
  const notarize = group(['APPLE_ID', 'APPLE_PASSWORD', 'APPLE_TEAM_ID'])
  if (notarize && !apple) throw new Error('Apple notarization requires a signing certificate')
  group(['WINDOWS_CERTIFICATE', 'WINDOWS_CERTIFICATE_PASSWORD'])
}
if (isMain(import.meta)) {
  checkReleaseEnvironment(process.env, process.argv.includes('--os-signing'))
  console.log('Release signing configuration checked')
}
