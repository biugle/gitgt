import type { AiIcon } from './preferences'
const providerAssets = import.meta.glob<string>('./agent-icons/*.svg', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

const shapes: Record<AiIcon, string> = {
  sparkles:
    '<path d="M10 2.5c1.1 4.2 3.3 6.4 7.5 7.5-4.2 1.1-6.4 3.3-7.5 7.5C8.9 13.3 6.7 11.1 2.5 10 6.7 8.9 8.9 6.7 10 2.5Z"/><path d="M19 13c.5 2.8 1.7 4 4 4.5-2.3.6-3.5 1.8-4 4.5-.6-2.7-1.8-3.9-4-4.5 2.2-.5 3.4-1.7 4-4.5Z"/>',
  star: '<path fill="black" stroke="none" d="M12 1.5 14.8 9.2 22.5 12 14.8 14.8 12 22.5 9.2 14.8 1.5 12 9.2 9.2Z"/>',
  robot:
    '<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M2 12v4m20-4v4M9 16h6"/><circle cx="8.5" cy="12" r=".8" fill="black"/><circle cx="15.5" cy="12" r=".8" fill="black"/>',
  wand: '<path d="m4 20 12-12 3 3L7 23zM4 3v6M1 6h6m12-5v6m-3-3h6M10 8l2 2"/>',
  brain:
    '<path d="M12 5a4 4 0 0 0-7 2 4 4 0 0 0-1 7 4 4 0 0 0 3 5 4 4 0 0 0 5 0 4 4 0 0 0 5 0 4 4 0 0 0 3-5 4 4 0 0 0-1-7 4 4 0 0 0-7-2v14M7 8c0 3 3 3 3 3m7-3c0 3-3 3-3 3m-7 5c0-2 2-3 2-3m8 3c0-2-2-3-2-3"/>',
}
export function aiMask(icon: AiIcon) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shapes[icon]}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
export const agentImages: Record<string, string> = Object.fromEntries(
  Object.entries(providerAssets).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, -4),
    url,
  ]),
)
export const monochromeAgent = (id: string) => !['claude', 'gemini'].includes(id)
