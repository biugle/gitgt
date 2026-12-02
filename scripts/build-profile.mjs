import { resolve } from 'node:path'
/** Derive a development overlay without rewriting production product/native metadata. */
export function buildProfile(
  config,
  tauri,
  input,
  environment = process.env,
  root = process.cwd(),
) {
  const development = input[0] === 'dev' || input.includes('--development')
  const args = input.filter((argument) => argument !== '--development' && argument !== '--')
  if (!development) return { args, environment: { ...environment } }
  if (args.includes('--config') || args.includes('-c'))
    throw new Error('Development identity cannot be overridden with --config')
  if (
    !config.development?.identifier ||
    config.development.identifier === config.identifier ||
    !config.development.name
  )
    throw new Error('A distinct development identity is required')
  const overlay = {
    productName: config.development.name,
    identifier: config.development.identifier,
    app: {
      windows: tauri.app.windows.map((window) => ({ ...window, title: config.development.name })),
    },
    bundle: { createUpdaterArtifacts: false },
  }
  return {
    args: [...args, '--config', JSON.stringify(overlay)],
    environment: {
      ...environment,
      VITE_GITGT_DEVELOPMENT: 'true',
      CARGO_TARGET_DIR: resolve(root, 'src-tauri/target/development'),
    },
  }
}
