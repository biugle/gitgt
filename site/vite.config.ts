import { defineConfig, normalizePath } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import site from './site.config.json' with { type: 'json' }
import githubStars from '../api/github-stars.ts'
import githubRelease from '../api/github-release.ts'
import { LOCALES } from '../src/shared/locale.ts'
import { catalogs, loadCatalog, packCatalog } from './src/i18n.ts'
const root = fileURLToPath(new URL('.', import.meta.url))
const translations = new Map(
  LOCALES.filter(({ id }) => id !== 'en').map(({ id }) => [
    normalizePath(resolve(root, `src/messages/${id}.ts`)),
    id,
  ]),
)
export default defineConfig(({ command }) => ({
  cacheDir: resolve(root, '../node_modules/.vite/website'),
  plugins: [
    {
      name: 'gitgt-website-translations',
      apply: 'build',
      async load(id) {
        const locale = translations.get(id)
        if (!locale) return
        await loadCatalog(locale)
        const values = packCatalog(catalogs[locale]!)
        return `import { unpackCatalog } from '../i18n.ts'
          export const catalog = unpackCatalog(${JSON.stringify(values)})`
      },
    },
    {
      name: 'gitgt-public-metadata',
      configureServer(server) {
        server.middlewares.use('/api/github-stars', githubStars)
        server.middlewares.use('/api/github-release', githubRelease)
      },
      configurePreviewServer(server) {
        server.middlewares.use('/api/github-stars', githubStars)
        server.middlewares.use('/api/github-release', githubRelease)
      },
    },
  ],
  root,
  base: process.env.SITE_BASE_PATH || './',
  publicDir: resolve(
    root,
    command === 'serve' ? '.generated/dev/public' : '.generated/build/public',
  ),
  server: {
    host: '127.0.0.1',
    port: site.port,
    strictPort: true,
    fs: {
      allow: [resolve(root, '..')],
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.agents/**',
        '**/.skillshare/**',
        '**/.claude/**',
        '**/.cursor/**',
        '**/CLAUDE.md',
        '**/.impeccable/**',
        '**/docs/**',
        '**/AGENTS.md',
        '**/PRODUCT.md',
        '**/DESIGN.md',
        '**/src-tauri/**',
      ],
    },
  },
  preview: { host: '127.0.0.1', port: site.port, strictPort: true },
  build: {
    outDir: resolve(root, '../site-dist'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'safari15',
    rollupOptions: {
      input: resolve(root, 'index.html'),
    },
  },
}))
