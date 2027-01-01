import { defineConfig } from 'vitest/config'
import { normalizePath } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import product from './app.config.json' with { type: 'json' }
import { LOCALES } from './src/features/git/i18n/types.ts'

const translations = new Map(
  LOCALES.filter((locale) => locale !== 'en').map((locale) => [
    normalizePath(
      fileURLToPath(new URL(`./src/features/git/i18n/messages/${locale}.ts`, import.meta.url)),
    ),
    locale,
  ]),
)

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'gitgt-git-translations',
      apply: 'build',
      async load(id) {
        const locale = translations.get(id)
        if (!locale) return
        const { catalogLoaders, packCatalog } = await import('./src/features/git/i18n/catalogs.ts')
        const entries = Object.entries(await catalogLoaders[locale]())
        if (entries.length !== 1) throw new Error(`Expected one Git catalog in ${id}`)
        const [name, catalog] = entries[0]
        return `import { unpackCatalog } from '../catalogs'
          export const ${name} = unpackCatalog(${JSON.stringify(packCatalog(catalog))})`
      },
    },
    {
      name: 'gitgt-development-identity',
      transformIndexHtml: {
        order: 'pre',
        handler(html, context) {
          if (!context.server && process.env.VITE_GITGT_DEVELOPMENT !== 'true') return html
          return html
            .replace(/<title>[^<]*<\/title>/, `<title>${product.development.name}</title>`)
            .replace(
              /(<meta name="gitgt-id" content=")[^"]*/,
              `$1${product.development.identifier}`,
            )
        },
      },
    },
  ],
  worker: { format: 'es' },
  // Discover the worker's dynamic grammars in the initial dev scan. Late discovery
  // invalidates the worker's dependency URLs on a cold first preview.
  optimizeDeps: { entries: ['index.html', 'src/features/git/lib/syntax.worker.ts'] },
  cacheDir: 'node_modules/.vite/desktop',
  clearScreen: false,
  server: {
    port: 1430,
    strictPort: true,
    host: '127.0.0.1',
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/.agents/**',
        '**/.skillshare/**',
        '**/.claude/**',
        '**/.cursor/**',
        '**/docs/**',
        '**/site/**',
        '**/site-dist/**',
        '**/artifacts/**',
        '**/.impeccable/**',
      ],
    },
    fs: {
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
      ],
    },
  },
  preview: { port: 1431, strictPort: true },
  build: { target: 'safari15', sourcemap: false, minify: 'oxc', chunkSizeWarningLimit: 100 },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'site/src/**/*.test.ts'],
    maxWorkers: 1,
  },
})
