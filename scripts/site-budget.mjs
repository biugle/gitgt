import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { resolve } from 'node:path'
const config = JSON.parse(readFileSync('site/site.config.json', 'utf8'))
for (const key of ['detailWidth', 'wallRows', 'wallSpeedPxPerSecond'])
  if (!Number.isSafeInteger(config.presentation?.[key]) || config.presentation[key] <= 0)
    throw new Error('Website presentation configuration must contain positive integer values')
if (!Array.isArray(config.screenshots)) throw new Error('Website screenshots must be an array')
if (
  !Number.isSafeInteger(config.github?.refreshMinIntervalMs) ||
  config.github.refreshMinIntervalMs <= 0
)
  throw new Error('Keep a positive foreground refresh interval')
if (
  !Array.isArray(config.faq) ||
  !config.faq.every((item) => typeof item.question === 'string' && typeof item.answer === 'string')
)
  throw new Error('FAQ entries must reference localized question and answer keys')
const assets = readdirSync('site-dist/assets').filter((name) => /\.(js|css)$/.test(name))
const runtimeBytes = assets.reduce(
  (sum, name) => sum + gzipSync(readFileSync(resolve('site-dist/assets', name))).length,
  0,
)
if (runtimeBytes > config.budgets.runtimeGzipBytes)
  throw new Error('Website runtime exceeded its configured budget')
const images = ['screenshots', 'brand'].flatMap((dir) => {
  const root = resolve('site-dist', dir)
  if (!existsSync(root)) return []
  return readdirSync(root)
    .filter((name) => /\.(png|jpe?g|webp|svg)$/i.test(name))
    .map((name) => resolve(root, name))
})
const imageBytes = images.reduce((sum, path) => sum + statSync(path).size, 0)
if (imageBytes > config.budgets.imageBytes)
  throw new Error('Website images exceeded their configured budget')
for (const { src, darkSrc } of [...config.screenshots, ...config.brand])
  for (const name of [src, darkSrc].filter(Boolean))
    if (!images.includes(resolve('site-dist', name)))
      throw new Error(`Missing or unbudgeted website image: ${name}`)
for (const name of assets) {
  const text = readFileSync(resolve('site-dist/assets', name), 'utf8')
  if (/__TAURI_INTERNALS__|tauri-drag-region|THESIS:|OWN-WORLD:|SEED REFERENCE:/.test(text))
    throw new Error('Native bridge or design metadata leaked into the website')
}
console.log(
  `Website JS + CSS gzip: ${runtimeBytes} / ${config.budgets.runtimeGzipBytes} bytes; images: ${imageBytes} / ${config.budgets.imageBytes} bytes`,
)
