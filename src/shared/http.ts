export async function withTimeout<T>(
  request: (signal: AbortSignal) => Promise<T>,
  milliseconds = 10_000,
  owner?: AbortSignal,
): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (owner?.aborted) throw new DOMException('Aborted', 'AbortError')
  owner?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(abort, milliseconds)
  try {
    return await request(controller.signal)
  } finally {
    clearTimeout(timeout)
    owner?.removeEventListener('abort', abort)
  }
}
export async function readLimitedJson(response: Response, maximumBytes: number): Promise<unknown> {
  if (!response.ok || !response.body) {
    // Do not keep streaming an error page or let cleanup mask its HTTP status.
    void response.body?.cancel().catch(() => {})
    throw new Error(`Request failed: ${response.status}`)
  }
  const reader = response.body.getReader()
  let bytes = new Uint8Array(Math.min(maximumBytes, 8192))
  let size = 0
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      const next = size + result.value.byteLength
      if (next > maximumBytes) throw new Error('JSON response exceeds the size limit')
      if (next > bytes.length) {
        const larger = new Uint8Array(Math.min(maximumBytes, Math.max(next, bytes.length * 2)))
        larger.set(bytes)
        bytes = larger
      }
      bytes.set(result.value, size)
      size = next
    }
  } finally {
    // A stalled transport must not hold the size error or the reader lock.
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
}
