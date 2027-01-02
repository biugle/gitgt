import { defineConfig } from 'vitest/config'
import { normalizePath } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import product from './app.config.json' with { type: 'json' }
import { packValues } from './src/shared/catalog.ts'
import { loadShellCatalog } from './src/i18n.ts'
import { loadRepositoryCatalog } from './src/repository-copy.ts'
import { LOCALES } from './src/features/git/i18n/types.ts'

// Keep catalogs independently lazy. A single delimited block avoids one JS literal per label.
function textBlock(values: string[]) {
  const separator = ['^', '~', '\u001f'].find((delimiter) =>
    values.every((value) => !value.includes(delimiter)),
  )
  if (!separator) return JSON.stringify(values)
  return JSON.stringify(values.join(separator)) + '.split(' + JSON.stringify(separator) + ')'
}

const englishCatalogs = new Map(
  (
    [
      [
        './src/features/git/i18n/messages/en.ts',
        {
          name: 'en',
          load: async () => (await import('./src/features/git/i18n/messages/en.ts')).en,
        },
      ],
      ['./src/i18n-catalogs/en.ts', { name: 'catalog', load: () => loadShellCatalog('en') }],
      [
        './src/repository-catalogs/en.ts',
        { name: 'catalog', load: () => loadRepositoryCatalog('en') },
      ],
    ] as const
  ).map(
    ([path, entry]) =>
      [normalizePath(fileURLToPath(new URL(path, import.meta.url))), entry] as const,
  ),
)
const translations = new Map(
  LOCALES.filter((locale) => locale !== 'en').map((locale) => [
    normalizePath(
      fileURLToPath(new URL(`./src/features/git/i18n/messages/${locale}.ts`, import.meta.url)),
    ),
    locale,
  ]),
)

// Pack the optional shell and repository catalogs exactly like the Git catalogs.
// The fallback is already loaded whenever the corresponding surface is active.
const shellTranslations = new Map(
  LOCALES.filter((locale) => locale !== 'en').flatMap((locale) =>
    (['i18n-catalogs', 'repository-catalogs'] as const).map(
      (folder) =>
        [
          normalizePath(fileURLToPath(new URL(`./src/${folder}/${locale}.ts`, import.meta.url))),
          { locale, load: folder === 'i18n-catalogs' ? loadShellCatalog : loadRepositoryCatalog },
        ] as const,
    ),
  ),
)

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'gitgt-editor-load-boundary',
      apply: 'build',
      generateBundle(_, bundle) {
        // Walk ordinary app and lazy Git/settings entry points. The editor’s
        // explicit open actions are the only dynamic edges allowed to load CodeMirror.
        const chunks = Object.values(bundle).filter((chunk) => chunk.type === 'chunk')
        const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
        const pending = chunks.filter((chunk) => chunk.isEntry)
        const seen = new Set<string>()
        while (pending.length) {
          const chunk = pending.pop()!
          if (seen.has(chunk.fileName)) continue
          seen.add(chunk.fileName)
          if (chunk.moduleIds.some((id) => normalizePath(id).includes('/@codemirror/')))
            this.error('CodeMirror is reachable before opening a file: ' + chunk.fileName)
          for (const name of [...chunk.imports, ...chunk.dynamicImports]) {
            const next = byName.get(name)
            if (!next) continue
            if (
              chunk.dynamicImports.includes(name) &&
              /\/features\/editor\/(EditorDialog|config-entry|CompareEditor)\.tsx$/.test(
                normalizePath(next.facadeModuleId ?? ''),
              )
            )
              continue
            pending.push(next)
          }
        }
      },
    },
    {
      name: 'gitgt-git-translations',
      apply: 'build',
      async load(id) {
        const english = englishCatalogs.get(id)
        if (english) {
          const source = await english.load()
          // Preserve property order so optional catalogs can rebuild against these exact keys.
          return `const keys=${textBlock(Object.keys(source))}, values=${textBlock(Object.values(source))}
            export const ${english.name} = Object.fromEntries(keys.map((key,i)=>[key,values[i]]))`
        }
        const shell = shellTranslations.get(id)
        if (shell) {
          const values = packValues(await shell.load('en'), await shell.load(shell.locale))
          return `import { catalog as en } from './en'
            import { unpackValues } from '../shared/catalog'
            export const catalog = unpackValues(en, ${textBlock(values)})`
        }
        const locale = translations.get(id)
        if (!locale) return
        const { catalogLoaders, packCatalog } = await import('./src/features/git/i18n/catalogs.ts')
        const entries = Object.entries(await catalogLoaders[locale]())
        if (entries.length !== 1) throw new Error(`Expected one Git catalog in ${id}`)
        const [name, catalog] = entries[0]
        return `import { unpackCatalog } from '../catalogs'
          export const ${name} = unpackCatalog(${textBlock(packCatalog(catalog))})`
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
