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
const images = existsSync('site-dist/screenshots')
  ? readdirSync('site-dist/screenshots').filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
  : []
const imageBytes = images.reduce(
  (sum, name) => sum + statSync(resolve('site-dist/screenshots', name)).size,
  0,
)
if (imageBytes > config.budgets.imageBytes)
  throw new Error('Website screenshots exceeded their configured budget')
for (const screenshot of config.screenshots)
  for (const name of [screenshot.src, screenshot.darkSrc].filter(Boolean))
    if (!statSync(resolve('site-dist', name)).isFile())
      throw new Error('Missing website screenshot')
for (const name of assets) {
  const text = readFileSync(resolve('site-dist/assets', name), 'utf8')
  if (/__TAURI_INTERNALS__|tauri-drag-region|THESIS:|OWN-WORLD:|SEED REFERENCE:/.test(text))
    throw new Error('Native bridge or design metadata leaked into the website')
}
console.log(
  `Website JS + CSS gzip: ${runtimeBytes} / ${config.budgets.runtimeGzipBytes} bytes; screenshots: ${imageBytes} / ${config.budgets.imageBytes} bytes`,
)
