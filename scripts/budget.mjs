import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const config = JSON.parse(readFileSync('app.config.json', 'utf8'))
const initialLimit =
  config.budgets.initialGzipBytes * (process.env.VITE_GITGT_DEVELOPMENT === 'true' ? 2 : 1)
// Vite copies public scripts such as theme-boot.js to the output root, outside assets/.
function* runtimeFiles(prefix = '') {
  for (const entry of readdirSync('dist/' + prefix, { withFileTypes: true })) {
    const name = prefix + entry.name
    if (entry.isDirectory()) yield* runtimeFiles(name + '/')
    else if (entry.isFile() && /\.(?:m?js|css)$/i.test(name)) yield name
  }
}
// HTML supplies lookup keys only; never open a path from the document.
const html = readFileSync('dist/index.html', 'utf8')
const initialFiles = new Set(
  Array.from(
    html.matchAll(
      /<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"'?#]+\.(?:m?js|css))(?:[?#][^"']*)?["']/gi,
    ),
    (match) => match[1].replace(/^\.?\//, ''),
  ),
)
if (!initialFiles.size) throw new Error('Could not identify the initial desktop assets')
let initial = 0
let total = 0
for (const name of runtimeFiles()) {
  const contents = readFileSync('dist/' + name)
  const bytes = gzipSync(contents).length
  total += bytes
  console.log(`${name}: ${contents.length} bytes; gzip ${bytes} bytes`)
  if (initialFiles.delete(name)) initial += bytes
}
if (initialFiles.size)
  throw new Error(`Missing initial desktop asset: ${[...initialFiles].join(', ')}`)
if (initial > initialLimit) throw new Error('Initial JS + CSS exceeds configured budget')
if (total > config.budgets.totalGzipBytes)
  throw new Error('Total runtime bundle exceeds configured budget')
console.log(
  `Initial JS + CSS gzip: ${initial} / ${initialLimit} bytes; total: ${total} / ${config.budgets.totalGzipBytes} bytes`,
)
