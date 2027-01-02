// Never infer from repository content or turn a file name into an import path.
const languages = {
  javascript: 'js mjs cjs',
  typescript: 'ts mts cts',
  jsx: 'jsx',
  tsx: 'tsx',
  markup: 'htm html svg xml vue svelte astro xhtml plist',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  json: 'json jsonl jsonc geojson',
  yaml: 'yaml yml',
  toml: 'toml',
  ini: 'ini cfg properties editorconfig gitconfig gitmodules',
  ignore: 'ignore gitignore npmignore hgignore',
  sshconfig: 'ssh_config',
  markdown: 'md mdx markdown',
  sql: 'sql',
  graphql: 'gql graphql',
  bash: 'bash sh zsh bashrc zshrc',
  powershell: 'ps1 psm1 psd1',
  python: 'py pyw pyi',
  go: 'go',
  rust: 'rs',
  java: 'java',
  kotlin: 'kt kts',
  swift: 'swift',
  dart: 'dart',
  c: 'c h',
  cpp: 'cpp cc cxx hpp hh hxx',
  csharp: 'cs',
  objectivec: 'm mm',
  php: 'php phtml',
  ruby: 'rb gemspec',
  scala: 'scala sc',
  lua: 'lua',
  perl: 'pl pm',
  groovy: 'groovy gradle',
  r: 'r',
  docker: 'dockerfile',
  makefile: 'makefile mk',
  diff: 'diff patch',
}
export type Language = keyof typeof languages
export const languageOptions = (Object.keys(languages) as Language[]).map((id) => ({
  id,
  label: id.toUpperCase(),
}))
const extensions = new Map(
  (Object.keys(languages) as Language[]).flatMap((language) =>
    languages[language].split(' ').map((ext) => [ext, language] as const),
  ),
)
export function syntaxLanguage(path: string) {
  const normalized = path.replaceAll('\\', '/').toLowerCase()
  const name = normalized.split('/').pop()!
  if (/(^|\/)\.git\/config$/.test(normalized)) return 'ini'
  if (/(^|\/)\.ssh\/config$/.test(normalized)) return 'sshconfig'
  if (name.startsWith('dockerfile.')) return 'docker'
  return extensions.get(name.slice(name.lastIndexOf('.') + 1))
}

export type Side = 'old' | 'new'
// A missing line is omitted, an undefined row (a hunk boundary) resets lexical context.
export type SyntaxInput = {
  language: Language
  new: (string | null | undefined)[]
  old?: (string | null | undefined)[]
  light: boolean
}
export type Tone =
  'comment' | 'keyword' | 'string' | 'number' | 'type' | 'function' | 'property' | 'operator'
export type Tokens = [start: number, end: number, tone: Tone][]
export type SyntaxResult = Partial<Record<Side, Tokens[]>>
