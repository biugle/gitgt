import { afterEach, expect, it, vi } from 'vitest'
import config from '../../app.config.json'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})
it('keeps production identity and isolates browser caches for both development entry points', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_GITGT_DEVELOPMENT', 'false')
  vi.resetModules()
  const production = await import('./product')
  expect(production.productStorageNamespace).toBe(config.identifier)
  expect(production.productName).toBe(config.name)
  vi.stubEnv('VITE_GITGT_DEVELOPMENT', 'true')
  vi.resetModules()
  const packagedDev = await import('./product')
  expect(packagedDev.productStorageNamespace).toBe('d')
  expect(packagedDev.productName).toBe(config.development.name)
  vi.stubEnv('VITE_GITGT_DEVELOPMENT', 'false')
  vi.stubEnv('DEV', true)
  vi.resetModules()
  const viteDev = await import('./product')
  expect(viteDev.productStorageNamespace).toBe('d')
})
