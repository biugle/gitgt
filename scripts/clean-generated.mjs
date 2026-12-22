import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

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

  // Cargo's default and target-triple layouts, with the separate development target root.
  for (const buildRoot of [target, resolve(target, 'development')]) {
    if (!directory(buildRoot)) continue
    for (const profile of ['debug', 'release']) {
      const output = resolve(buildRoot, profile)
      if (directory(output)) remove(resolve(output, 'bundle'))
    }
    for (const entry of readdirSync(buildRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || ['debug', 'release', 'development'].includes(entry.name)) continue
      const triple = resolve(buildRoot, entry.name)
      for (const profile of ['debug', 'release']) {
        const output = resolve(triple, profile)
        if (directory(output)) remove(resolve(output, 'bundle'))
      }
    }
  }
  return removed
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, '..')
  const removed = cleanGenerated(root)
  console.log(removed.length ? `Removed ${removed.join(', ')}` : 'No generated outputs to remove')
}
