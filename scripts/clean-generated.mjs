import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { isMain } from './is-main.mjs'

function directory(path) {
  // lstat deliberately keeps symlinked directories outside this cleanup's scope.
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false
}

/** Remove only repository-owned generated outputs, without traversing compiler caches. */
export function cleanGenerated(root) {
  const removed = []
  const remove = (path) => {
    if (!directory(path)) return
    rmSync(path, { recursive: true })
    removed.push(relative(root, path))
  }
  for (const name of ['dist', 'site-dist', '.local-acceptance']) remove(resolve(root, name))
  const site = resolve(root, 'site')
  if (directory(site)) remove(resolve(site, '.generated'))
  const native = resolve(root, 'src-tauri')
  const target = resolve(native, 'target')
  if (!directory(native) || !directory(target)) return removed

  // Only supported Cargo targets may own platform bundles under this checkout.
  const nativeTarget =
    /^(?:(?:universal|aarch64|x86_64)-apple-darwin|(?:aarch64|x86_64)-unknown-linux-gnu|(?:aarch64|x86_64|i686)-pc-windows-(?:msvc|gnu|gnullvm))$/
  const removeBundles = (base) => {
    for (const profile of ['debug', 'release']) {
      const output = resolve(base, profile)
      if (directory(output)) remove(resolve(output, 'bundle'))
    }
  }
  for (const buildRoot of [target, resolve(target, 'development')]) {
    if (!directory(buildRoot)) continue
    removeBundles(buildRoot)
    for (const entry of readdirSync(buildRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && nativeTarget.test(entry.name))
        removeBundles(resolve(buildRoot, entry.name))
    }
  }
  return removed
}

if (isMain(import.meta)) {
  const root = resolve(import.meta.dirname, '..')
  const removed = cleanGenerated(root)
  console.log(removed.length ? `Removed ${removed.join(', ')}` : 'No generated outputs to remove')
}
