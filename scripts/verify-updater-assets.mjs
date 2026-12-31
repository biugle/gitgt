import { isMain } from './is-main.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, basename } from 'node:path'
import { decodeSigningText } from './release-preflight.mjs'

export function verifyUpdaterAssets(directory, manifest, publicKey, verify = execFileSync) {
  const key = decodeSigningText(publicKey, 'public key')
  const temporary = mkdtempSync(join(tmpdir(), 'gitgt-signatures-'))
  try {
    const keyPath = join(temporary, 'public.key'),
      signaturePath = join(temporary, 'artifact.sig')
    writeFileSync(keyPath, key)
    const names = new Set(
      Object.values(manifest.platforms).map((platform) =>
        decodeURIComponent(new URL(platform.url).pathname.split('/').pop()),
      ),
    )
    for (const name of names) {
      if (basename(name) !== name || name.includes('\\') || name === '..')
        throw new Error('Invalid updater artifact path')
      const signature = decodeSigningText(
        readFileSync(resolve(directory, name + '.sig'), 'utf8'),
        'signature',
      )
      writeFileSync(signaturePath, signature)
      try {
        verify(
          'minisign',
          ['-V', '-p', keyPath, '-m', resolve(directory, name), '-x', signaturePath],
          { stdio: 'pipe' },
        )
      } catch {
        throw new Error(`Updater signature verification failed: ${name}`)
      }
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}
if (isMain(import.meta)) {
  verifyUpdaterAssets(
    process.argv[2],
    JSON.parse(readFileSync('latest.json', 'utf8')),
    process.env.UPDATER_KEY,
  )
  console.log('Every updater artifact matches the configured public key')
}
