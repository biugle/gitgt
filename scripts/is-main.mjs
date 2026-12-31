import { realpathSync } from 'node:fs'

/** Node 22.12 supports import.meta.filename but not yet import.meta.main. */
export function isMain(meta) {
  if (typeof meta.main === 'boolean') return meta.main
  if (!process.argv[1]) return false
  try {
    return realpathSync(process.argv[1]) === meta.filename
  } catch {
    return false
  }
}
