export function normalizeRepository(value: string): string {
  return /^[\w.-]+\/[\w.-]+$/.test(value) &&
    value.split('/').every((part) => part !== '.' && part !== '..')
    ? value
    : ''
}
