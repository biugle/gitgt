import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import site from './site.config.json' with { type: 'json' }
import githubStars from '../api/github-stars'
import githubRelease from '../api/github-release'
const root = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig(({ command }) => ({
  cacheDir: resolve(root, '../node_modules/.vite/website'),
  plugins: [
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
