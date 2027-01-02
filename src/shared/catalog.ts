// The English fallback supplies the key order for optional language chunks.
type Catalog = Record<string, string>
export function packValues(reference: Catalog, translation: Catalog): string[] {
  const keys = Object.keys(reference)
  if (Object.keys(translation).length !== keys.length) throw new Error('Invalid translation count')
  return keys.map((key) => {
    if (!Object.hasOwn(translation, key) || !translation[key])
      throw new Error('Missing translation: ' + key)
    // Reuse source labels and shared English terms without repeating either in lazy chunks.
    const value = translation[key]
    if (value === '~') throw new Error('Reserved translation marker: ' + key)
    return value === key ? '' : value === reference[key] ? '~' : value
  })
}
export function unpackValues(reference: Catalog, values: string[]): Catalog {
  const keys = Object.keys(reference)
  if (keys.length !== values.length) throw new Error('Invalid translation count')
  return Object.fromEntries(
    keys.map((key, index) => [key, values[index] === '~' ? reference[key] : values[index] || key]),
  )
}
