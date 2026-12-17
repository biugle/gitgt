import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { test } from 'node:test'
import { minifyThemeBoot } from './minify-theme-boot.mjs'

const source = readFileSync(new URL('../public/theme-boot.js', import.meta.url), 'utf8')
const colorKeys = [
  'bg',
  'panel',
  'panel-alt',
  'border',
  'fg',
  'muted',
  'accent',
  'accent-fg',
  'hover',
  'active',
  'selection',
  'success',
  'warning',
  'danger',
  'activity-bar',
  'title-bar',
  'tab-bar',
  'status-bar',
  'tab',
  'shadow',
]

function runThemeBoot(code, scenario) {
  const properties = new Map()
  const root = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty: (key, value) => properties.set(key, value),
    },
  }
  const localStorage = {
    getItem(key) {
      if (scenario.storageFailure) throw new Error('Storage is unavailable')
      return Object.hasOwn(scenario.storage ?? {}, key) ? scenario.storage[key] : null
    },
  }
  runInNewContext(code, {
    document: {
      documentElement: root,
      querySelector: () => ({ content: 'dev.gitgt.desktop' }),
    },
    localStorage,
    matchMedia: () => ({ matches: scenario.systemDark }),
  })
  return {
    dataset: root.dataset,
    colorScheme: root.style.colorScheme,
    properties: Object.fromEntries(properties),
  }
}

test('emitted theme bootstrap preserves first-paint decisions and safe fallbacks', () => {
  const cachedColors = Object.fromEntries(colorKeys.map((key) => [`--c-${key}`, '#abc']))
  const scenarios = [
    {
      systemDark: true,
      storage: {
        '.appearance': JSON.stringify({ id: 'ocean', dark: true, vars: cachedColors }),
        '.preferences': JSON.stringify({ appearance: 'system', themeDark: 'ocean' }),
      },
    },
    {
      systemDark: false,
      storage: {
        '.appearance': JSON.stringify({ id: 'tide', dark: false, vars: cachedColors }),
        '.preferences': JSON.stringify({ appearance: 'light', themeLight: 'tide' }),
      },
    },
    {
      systemDark: true,
      storage: {
        '.appearance': JSON.stringify({
          id: 'unsafe',
          dark: true,
          vars: { ...cachedColors, '--c-bg': 'url(javascript:alert(1))' },
        }),
        '.preferences': '[]',
      },
    },
    {
      systemDark: false,
      storage: { '.appearance': 'x'.repeat(131_073), '.preferences': '{', '.theme': 'dark' },
    },
    { systemDark: true, storageFailure: true },
  ]
  const minified = minifyThemeBoot(source, 'public/theme-boot.js')

  assert.ok(gzipSync(minified).length < gzipSync(source).length)
  for (const scenario of scenarios)
    assert.deepEqual(runThemeBoot(minified, scenario), runThemeBoot(source, scenario))
})
