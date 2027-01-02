import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { cleanGenerated } from '../clean-generated.mjs'
import { developmentIdentity } from '../build-profile.mjs'

export function removeMacDevBundles(development, directories, readIdentifier) {
  const removed = []
  for (const directory of directories) {
    const bundle = join(directory, `${development.name}.app`)
    const info = lstatSync(bundle, { throwIfNoEntry: false })
    if (!info) continue
    if (!lstatSync(directory).isDirectory() || !info.isDirectory()) {
      throw new Error(`Refusing to remove a linked or unexpected application: ${bundle}`)
    }
    if (readIdentifier(bundle) !== development.identifier) {
      throw new Error(
        `Refusing to remove an application with a different bundle identifier: ${bundle}`,
      )
    }
    rmSync(bundle, { recursive: true })
    removed.push(bundle)
  }
  return removed
}

function quitMacDev({ identifier, name }) {
  // Ask the running application to terminate normally so it can save state and finish writes.
  const script = `
    ObjC.import('AppKit');
    function run(argv) {
      const matching = () => $.NSRunningApplication.runningApplicationsWithBundleIdentifier($(argv[0])).js.filter(
        app => ObjC.unwrap(app.bundleURL.lastPathComponent) === argv[1]);
      matching().forEach(app => app.terminate);
      for (let attempt = 0; attempt < 120; attempt++) {
        if (matching().length === 0) return;
        $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));
      }
      throw new Error('Quit GitGT Dev normally before cleaning local packages');
    }`
  execFileSync(
    '/usr/bin/osascript',
    ['-l', 'JavaScript', '-e', script, identifier, `${name}.app`],
    {
      stdio: 'inherit',
    },
  )
}

export function nativeBinary(root) {
  const binary = readFileSync(resolve(root, 'src-tauri/Cargo.toml'), 'utf8').match(
    /^name = "([^"]+)"$/m,
  )?.[1]
  if (!binary) throw new Error('Cannot identify the development executable')
  return binary
}

export function cleanLocal(root) {
  const config = JSON.parse(readFileSync(join(root, 'app.config.json'), 'utf8'))
  const development = developmentIdentity(config)
  let removed = []
  if (process.platform === 'darwin') {
    quitMacDev(development)
    removed = removeMacDevBundles(
      development,
      ['/Applications', join(homedir(), 'Applications')],
      (bundle) =>
        execFileSync(
          '/usr/libexec/PlistBuddy',
          ['-c', 'Print:CFBundleIdentifier', join(bundle, 'Contents', 'Info.plist')],
          { encoding: 'utf8' },
        ).trim(),
    )
  } else if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        resolve(root, 'scripts/development/uninstall-dev.ps1'),
        development.name,
        development.identifier,
        `${nativeBinary(root)}.exe`,
      ],
      { stdio: 'inherit' },
    )
  }
  removed.push(...cleanGenerated(root))
  console.log(
    removed.length
      ? `Removed ${removed.join(', ')}`
      : 'No local generated outputs or Dev installations to remove',
  )
}

export async function withLocalCleanup(clean, task) {
  await clean()
  try {
    return await task()
  } finally {
    await clean()
  }
}
