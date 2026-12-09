import { readFileSync, readdirSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { resolve } from 'node:path'
const config = JSON.parse(readFileSync('app.config.json', 'utf8'))
const initialLimit =
  config.budgets.initialGzipBytes * (process.env.VITE_GITGT_DEVELOPMENT === 'true' ? 2 : 1)
const files = readdirSync('dist/assets').filter((name) => /\.(js|css)$/.test(name))
let total = 0
const initialFiles = new Set(
  Array.from(
    readFileSync('dist/index.html', 'utf8').matchAll(
      /(?:src|href)="\/?assets\/([^"?#]+\.(?:js|css))"/g,
    ),
    (match) => match[1],
  ),
)
let initial = 0
for (const name of files) {
  const bytes = gzipSync(readFileSync(resolve('dist/assets', name))).length
  total += bytes
  console.log(`${name}: ${statSync(resolve('dist/assets', name)).size} bytes; gzip ${bytes} bytes`)
  if (initialFiles.has(name)) initial += bytes
}
if (!initialFiles.size) throw new Error('Could not identify the initial desktop assets')
if (initial > initialLimit) throw new Error('Initial JS + CSS exceeds configured budget')
if (total > config.budgets.totalGzipBytes)
  throw new Error('Total runtime bundle exceeds configured budget')
console.log(
  `Initial JS + CSS gzip: ${initial} / ${initialLimit} bytes; total: ${total} / ${config.budgets.totalGzipBytes} bytes`,
)
