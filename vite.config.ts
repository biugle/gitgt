import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import product from './app.config.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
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
