import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const catalogGroups = [
  { name: 'shell', directory: 'src/i18n-catalogs', referenceLocale: 'en' },
  { name: 'git', directory: 'src/features/git/i18n/messages', referenceLocale: 'en' },
  { name: 'workspace-scan', directory: 'src/workspace-scan-messages', referenceLocale: 'en' },
  { name: 'repository', directory: 'src/repository-catalogs', referenceLocale: 'en' },
  { name: 'website', directory: 'site/src/messages', referenceLocale: 'en' },
]
const DRAFT_COPY = /\b(?:TBD|FIXME|XXX)\b|\b(?:undefined|null|NaN)\b|\[object Object\]/i
const TODO_MARKER = /\bTODO\b/
const SENTENCE_WORDS = 4

function sourceFile(path, text) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

function variable(initializerName, source) {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    if (!statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(source) !== initializerName) continue
      return declaration
    }
  }
  return undefined
}

function unwrap(expression) {
  let current = expression
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression
  }
  return current
}

function propertyKey(name, source) {
  if (
    ts.isIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNoSubstitutionTemplateLiteral(name) ||
    ts.isNumericLiteral(name)
  )
    return name.text
  throw new Error(`unsupported catalog key: ${name.getText(source)}`)
}

function readCatalog(path) {
  const source = sourceFile(path, readFileSync(path, 'utf8'))
  const exportedObjects = []
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue
    if (!statement.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!declaration.initializer) continue
      const initializer = unwrap(declaration.initializer)
      if (ts.isObjectLiteralExpression(initializer)) exportedObjects.push(initializer)
    }
  }
  if (exportedObjects.length !== 1)
    throw new Error(
      `${path}: expected one exported catalog object, found ${exportedObjects.length}`,
    )

  const catalog = new Map()
  for (const property of exportedObjects[0].properties) {
    if (!ts.isPropertyAssignment(property))
      throw new Error(`${path}: catalog entries must be static property assignments`)
    const key = propertyKey(property.name, source)
    const value = unwrap(property.initializer)
    if (!ts.isStringLiteral(value) && !ts.isNoSubstitutionTemplateLiteral(value))
      throw new Error(`${path}:${key}: translation value must be a static string`)
    if (catalog.has(key)) throw new Error(`${path}:${key}: duplicate catalog key`)
    catalog.set(key, value.text)
  }
  return catalog
}

function localeIds(projectRoot) {
  const path = join(projectRoot, 'src/shared/locale.ts')
  const source = sourceFile(path, readFileSync(path, 'utf8'))
  const declaration = variable('LOCALES', source)
  const initializer = declaration?.initializer && unwrap(declaration.initializer)
  if (!initializer || !ts.isArrayLiteralExpression(initializer))
    throw new Error(`${path}: LOCALES must remain a static array`)
  const locales = initializer.elements.map((element) => {
    if (!ts.isObjectLiteralExpression(element)) throw new Error(`${path}: invalid locale entry`)
    const id = element.properties.find(
      (property) =>
        ts.isPropertyAssignment(property) &&
        ts.isIdentifier(property.name) &&
        property.name.text === 'id',
    )
    if (!id || !ts.isPropertyAssignment(id)) throw new Error(`${path}: locale entry has no id`)
    const value = unwrap(id.initializer)
    if (!ts.isStringLiteral(value)) throw new Error(`${path}: locale id must be a string`)
    return value.text
  })
  if (new Set(locales).size !== locales.length) throw new Error(`${path}: duplicate locale id`)
  if (locales.length === 0) throw new Error(`${path}: at least one locale is required`)
  return locales
}

function placeholders(value) {
  return [...value.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]).sort()
}

function forms(value) {
  return value.split(' | ')
}

function looksLikeUntranslatedSentence(value, reference) {
  if (value.trim().toLocaleLowerCase() !== reference.trim().toLocaleLowerCase()) return false
  const words = value.match(/[A-Za-z]{2,}/g) ?? []
  return words.length >= SENTENCE_WORDS
}

export function validateCatalogSet({ name, localeList, referenceLocale, catalogs }) {
  const errors = []
  const reference = catalogs[referenceLocale]
  if (!reference) return [`${name}: missing reference locale ${referenceLocale}`]
  if (reference.size === 0) return [`${name}:${referenceLocale}: reference catalog is empty`]
  const referenceKeys = [...reference.keys()].sort()

  for (const locale of localeList) {
    const catalog = catalogs[locale]
    if (!catalog) {
      errors.push(`${name}:${locale}: catalog is missing`)
      continue
    }
    const keys = [...catalog.keys()].sort()
    if (JSON.stringify(keys) !== JSON.stringify(referenceKeys)) {
      const missing = referenceKeys.filter((key) => !catalog.has(key))
      const extra = keys.filter((key) => !reference.has(key))
      if (missing.length) errors.push(`${name}:${locale}: missing keys ${missing.join(', ')}`)
      if (extra.length) errors.push(`${name}:${locale}: extra keys ${extra.join(', ')}`)
    }

    for (const [key, value] of catalog) {
      const label = `${name}:${locale}:${key}`
      if (!value.trim()) {
        errors.push(`${label}: empty translation`)
        continue
      }
      if (value !== value.trim()) errors.push(`${label}: leading or trailing whitespace`)
      if (DRAFT_COPY.test(value) || TODO_MARKER.test(value))
        errors.push(`${label}: draft or runtime artifact text`)
      if (/[{}]/.test(value.replace(/\{\w+\}/g, '')))
        errors.push(`${label}: malformed interpolation placeholder`)

      const source = reference.get(key)
      if (source === undefined) continue
      const messageForms = forms(value)
      const sourceForms = forms(source)
      const sourceSignatures = sourceForms.map(placeholders)
      const referenceSignature = sourceSignatures[0]
      if (
        sourceSignatures.some(
          (signature) => JSON.stringify(signature) !== JSON.stringify(referenceSignature),
        )
      )
        errors.push(
          `${name}:${referenceLocale}:${key}: reference plural forms use different placeholders`,
        )
      for (const [index, form] of messageForms.entries()) {
        const formLabel = messageForms.length > 1 ? `${label} form ${index + 1}` : label
        const signature = placeholders(form)
        if (JSON.stringify(signature) !== JSON.stringify(referenceSignature))
          errors.push(`${formLabel}: interpolation placeholders do not match ${referenceLocale}`)
      }
      if (locale !== referenceLocale && looksLikeUntranslatedSentence(value, source))
        errors.push(`${label}: untranslated sentence matches ${referenceLocale}`)
    }
  }
  return errors
}

export function checkI18n(projectRoot = root) {
  const locales = localeIds(projectRoot)
  const errors = []
  let entryCount = 0
  for (const group of catalogGroups) {
    const directory = join(projectRoot, group.directory)
    const files = readdirSync(directory)
      .filter((file) => file.endsWith('.ts'))
      .map((file) => basename(file, '.ts'))
      .sort()
    if (JSON.stringify(files) !== JSON.stringify([...locales].sort())) {
      const missing = locales.filter((locale) => !files.includes(locale))
      const extra = files.filter((locale) => !locales.includes(locale))
      if (missing.length) errors.push(`${group.name}: missing locale files ${missing.join(', ')}`)
      if (extra.length) errors.push(`${group.name}: unregistered locale files ${extra.join(', ')}`)
    }

    const catalogs = Object.fromEntries(
      files
        .filter((locale) => locales.includes(locale))
        .map((locale) => [locale, readCatalog(join(directory, `${locale}.ts`))]),
    )
    entryCount += catalogs[group.referenceLocale]?.size ?? 0
    errors.push(
      ...validateCatalogSet({
        name: group.name,
        localeList: locales,
        referenceLocale: group.referenceLocale,
        catalogs,
      }),
    )
  }
  return { errors, localeCount: locales.length, groupCount: catalogGroups.length, entryCount }
}
