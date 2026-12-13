import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkI18n, validateCatalogSet } from './i18n-check.mjs'

test('loads locale registry and catalogs from the supplied project root', () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'gitgt-i18n-'))
  const groups = [
    'src/i18n-catalogs',
    'src/features/git/i18n/messages',
    'src/workspace-scan-messages',
    'src/repository-catalogs',
    'site/src/messages',
  ]

  try {
    mkdirSync(join(projectRoot, 'src/shared'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'src/shared/locale.ts'),
      "export const LOCALES = [{ id: 'en' }] as const\n",
    )
    for (const [index, group] of groups.entries()) {
      mkdirSync(join(projectRoot, group), { recursive: true })
      writeFileSync(
        join(projectRoot, group, 'en.ts'),
        `export const catalog = { entry: 'Group ${index}' }\n`,
      )
    }

    assert.deepEqual(checkI18n(projectRoot), {
      errors: [],
      localeCount: 1,
      groupCount: groups.length,
      entryCount: groups.length,
    })
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('checks locale key sets, nonempty copy and exact placeholder multiset parity', () => {
  const errors = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'es'],
    catalogs: {
      en: new Map([
        ['ready', 'Ready for {name}'],
        ['count', '{count} item | {count} items'],
      ]),
      es: new Map([
        ['ready', 'Listo para {name}'],
        ['count', '{count} elemento | {count} elementos'],
      ]),
    },
  })
  assert.deepEqual(errors, [])
})

test('reports missing keys, blank entries, malformed placeholders and untranslated sentences', () => {
  const errors = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'fr'],
    catalogs: {
      en: new Map([
        ['action', 'Open the repository settings'],
        ['named', 'Hello {name}'],
        ['required', 'Required'],
      ]),
      fr: new Map([
        ['action', 'Open the repository settings'],
        ['named', 'Bonjour {user}'],
        ['required', '  '],
      ]),
    },
  })
  assert.ok(errors.some((error) => error.includes('untranslated sentence')))
  assert.ok(errors.some((error) => error.includes('interpolation placeholders do not match')))
  assert.ok(errors.some((error) => error.includes('empty translation')))

  const missing = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'fr'],
    catalogs: {
      en: new Map([['action', 'Open']]),
      fr: new Map(),
    },
  })
  assert.ok(missing.some((error) => error.includes('missing keys action')))
})

test('does not flag short shared product and protocol labels as untranslated sentences', () => {
  const errors = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'ja'],
    catalogs: {
      en: new Map([
        ['product', 'GitHub Actions'],
        ['protocol', 'SSH'],
      ]),
      ja: new Map([
        ['product', 'GitHub Actions'],
        ['protocol', 'SSH'],
      ]),
    },
  })
  assert.deepEqual(errors, [])
})

test('allows language-specific plural form counts while checking each form', () => {
  const errors = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'zh-CN', 'ru'],
    catalogs: {
      en: new Map([['count', '{count} file | {count} files']]),
      'zh-CN': new Map([['count', '{count} 个文件']]),
      ru: new Map([['count', '{count} файл | {count} файла | {count} файлов']]),
    },
  })
  assert.deepEqual(errors, [])
})

test('catches draft markers without mistaking the Spanish word todo for a marker', () => {
  const valid = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'es'],
    catalogs: {
      en: new Map([['select', 'Select all']]),
      es: new Map([['select', 'Seleccionar todo']]),
    },
  })
  assert.deepEqual(valid, [])

  const draft = validateCatalogSet({
    name: 'sample',
    referenceLocale: 'en',
    localeList: ['en', 'fr'],
    catalogs: {
      en: new Map([['label', 'Label']]),
      fr: new Map([['label', 'TODO']]),
    },
  })
  assert.ok(draft.some((error) => error.includes('draft or runtime artifact text')))
})
