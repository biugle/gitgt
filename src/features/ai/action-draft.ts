/** A generated Action is only accepted as a complete, bounded script draft. */
export function actionScript(text: string, maxBytes: number): string | null {
  const match = text.trim().match(/^```[^\r\n`]*\r?\n([\s\S]*?)\r?\n```$/)
  const command = match?.[1].trim()
  if (!command || command.includes('\0') || /(^|\n)```/.test(command)) return null
  return new TextEncoder().encode(command).length <= maxBytes ? command : null
}
