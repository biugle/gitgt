import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runChild } from '../run-child.mjs'
import { cleanLocal, nativeBinary, withLocalCleanup } from './clean-local.mjs'

const root = resolve(import.meta.dirname, '../..')
const config = JSON.parse(readFileSync(resolve(root, 'app.config.json'), 'utf8'))
const operation = process.argv[2]
const args = process.argv.slice(3).filter((argument) => argument !== '--')
const clean = () => cleanLocal(root)
const native = (...input) =>
  runChild(process.execPath, ['scripts/native.mjs', ...input], { cwd: root })
const node = (...input) => runChild(process.execPath, input, { cwd: root })

if (operation === 'clean') {
  clean()
} else {
  await withLocalCleanup(clean, async () => {
    if (operation === 'verify') {
      if (!process.env.npm_execpath)
        throw new Error('Run local verification through the pinned pnpm script')
      await node(process.env.npm_execpath, 'verify', ...args)
    } else if (operation === 'dev') {
      await native('dev', ...args)
    } else if (operation === 'app') {
      const target = resolve(root, 'src-tauri/target/development/release')
      if (process.platform === 'darwin') {
        await native('build', '--development', '--bundles', 'app')
        await runChild('/usr/bin/open', [
          '-W',
          resolve(target, 'bundle/macos', `${config.development.name}.app`),
        ])
      } else if (process.platform === 'win32' || process.platform === 'linux') {
        await native('build', '--development', '--no-bundle')
        const binary =
          process.platform === 'win32' ? `${config.development.name}.exe` : nativeBinary(root)
        await runChild(resolve(target, binary), [])
      } else {
        throw new Error('Local optimized application acceptance requires Linux, macOS or Windows')
      }
    } else if (operation === 'site') {
      if (process.platform !== 'darwin')
        throw new Error('Local .app website acceptance requires macOS')
      await native(
        'build',
        '--bundles',
        'app',
        '--config',
        '{"bundle":{"createUpdaterArtifacts":false}}',
      )
      await node('scripts/site-prepare.mjs', '--local')
      await node('node_modules/vite/bin/vite.js', '--config', 'site/vite.config.ts', ...args)
    } else {
      throw new Error('Choose clean, verify, dev, app or site')
    }
  })
}
