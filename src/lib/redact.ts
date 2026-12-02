/** Tool output can contain a repository URL or an authentication command. Never show its secrets. */
export function sanitizeGitText(text: string): string {
  return text
    .replace(/((?:https?|ssh):\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/(authorization:\s*(?:basic|bearer)\s+)\S+/gi, '$1[redacted]')
    .replace(
      /((?:password|passwd|token|secret|oauth_token|access_token)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s&]+)/gi,
      '$1[redacted]',
    )
}
