export const SAVED_SEARCH_LIMITS = { templates: 20, messageBytes: 512, recent: 5 } as const
export function normalizeSavedSearches(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  const encoder = new TextEncoder()
  for (const item of value) {
    if (result.length >= SAVED_SEARCH_LIMITS.templates) break
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (
      text &&
      !/[\x00-\x1f]/.test(text) &&
      encoder.encode(text).length <= SAVED_SEARCH_LIMITS.messageBytes &&
      !result.includes(text)
    )
      result.push(text)
  }
  return result
}
export function normalizeRecentSearches(value: unknown): string[] {
  const result: string[] = []
  for (const text of normalizeSavedSearches(value)) {
    if (!result.some((item) => item.toLocaleLowerCase() === text.toLocaleLowerCase()))
      result.push(text)
    if (result.length === SAVED_SEARCH_LIMITS.recent) break
  }
  return result
}
