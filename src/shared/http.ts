export async function withTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  milliseconds = 10_000,
): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), milliseconds)
  try {
    return await request(controller.signal)
  } finally {
    clearTimeout(timeout)
  }
}
export async function readLimitedJson(response: Response, maximumBytes: number): Promise<unknown> {
  if (!response.ok || !response.body) throw new Error(`Request failed: ${response.status}`)
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      size += result.value.byteLength
      if (size > maximumBytes) throw new Error('JSON response exceeds the size limit')
      chunks.push(result.value)
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}
