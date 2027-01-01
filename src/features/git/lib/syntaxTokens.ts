import type { TokenStream } from 'prismjs'
import type { Language, SyntaxInput, SyntaxResult, Tokens, Tone } from './syntax'

// Prism's entry point includes markup, CSS, C-like and JavaScript.
// Each additional grammar is a packaged module with explicit prerequisites.
const grammars = {
  typescript: async () => {
    await import('prismjs/components/prism-typescript.js')
  },
  jsx: async () => {
    await import('prismjs/components/prism-jsx.js')
  },
  tsx: async () => {
    await import('prismjs/components/prism-typescript.js')
    await import('prismjs/components/prism-jsx.js')
    await import('prismjs/components/prism-tsx.js')
  },
  scss: async () => {
    await import('prismjs/components/prism-scss.js')
  },
  sass: async () => {
    await import('prismjs/components/prism-sass.js')
  },
  less: async () => {
    await import('prismjs/components/prism-less.js')
  },
  json: async () => {
    await import('prismjs/components/prism-json.js')
  },
  yaml: async () => {
    await import('prismjs/components/prism-yaml.js')
  },
  toml: async () => {
    await import('prismjs/components/prism-toml.js')
  },
  ini: async () => {
    await import('prismjs/components/prism-ini.js')
  },
  ignore: async () => {
    await import('prismjs/components/prism-ignore.js')
  },
  markdown: async () => {
    await import('prismjs/components/prism-markdown.js')
  },
  sql: async () => {
    await import('prismjs/components/prism-sql.js')
  },
  graphql: async () => {
    await import('prismjs/components/prism-graphql.js')
  },
  bash: async () => {
    await import('prismjs/components/prism-bash.js')
  },
  powershell: async () => {
    await import('prismjs/components/prism-powershell.js')
  },
  python: async () => {
    await import('prismjs/components/prism-python.js')
  },
  go: async () => {
    await import('prismjs/components/prism-go.js')
  },
  rust: async () => {
    await import('prismjs/components/prism-rust.js')
  },
  java: async () => {
    await import('prismjs/components/prism-java.js')
  },
  kotlin: async () => {
    await import('prismjs/components/prism-kotlin.js')
  },
  swift: async () => {
    await import('prismjs/components/prism-swift.js')
  },
  dart: async () => {
    await import('prismjs/components/prism-dart.js')
  },
  c: async () => {
    await import('prismjs/components/prism-c.js')
  },
  cpp: async () => {
    await import('prismjs/components/prism-c.js')
    await import('prismjs/components/prism-cpp.js')
  },
  csharp: async () => {
    await import('prismjs/components/prism-csharp.js')
  },
  objectivec: async () => {
    await import('prismjs/components/prism-c.js')
    await import('prismjs/components/prism-objectivec.js')
  },
  php: async () => {
    await import('prismjs/components/prism-markup-templating.js')
    await import('prismjs/components/prism-php.js')
  },
  ruby: async () => {
    await import('prismjs/components/prism-ruby.js')
  },
  scala: async () => {
    await import('prismjs/components/prism-java.js')
    await import('prismjs/components/prism-scala.js')
  },
  lua: async () => {
    await import('prismjs/components/prism-lua.js')
  },
  perl: async () => {
    await import('prismjs/components/prism-perl.js')
  },
  groovy: async () => {
    await import('prismjs/components/prism-groovy.js')
  },
  r: async () => {
    await import('prismjs/components/prism-r.js')
  },
  docker: async () => {
    await import('prismjs/components/prism-docker.js')
  },
  makefile: async () => {
    await import('prismjs/components/prism-makefile.js')
  },
  diff: async () => {
    await import('prismjs/components/prism-diff.js')
  },
} satisfies Partial<Record<Language, () => Promise<void>>>

const tones = new Map<string, Tone>()
for (const [tone, types] of Object.entries({
  comment: 'comment prolog doctype',
  keyword: 'keyword atrule important tag selector',
  string: 'string attr-value char regex template-string',
  number: 'number boolean constant symbol',
  type: 'class-name builtin namespace',
  function: 'function function-variable',
  property: 'property attr-name variable parameter',
  operator: 'operator entity url',
}))
  for (const name of types.split(' ')) tones.set(name, tone as Tone)

// Send just offsets and a small palette index. The renderer always slices the original text.
export async function syntaxTokens(input: SyntaxInput): Promise<SyntaxResult> {
  const { default: prism } = await import('prismjs')
  const { language } = input
  if (language in grammars) await grammars[language as keyof typeof grammars]()
  const grammar =
    language === 'sshconfig'
      ? { comment: /^\s*#.*/m, keyword: /^\s*[^#\s=]+/m, string: /"[^"\n]*"/ }
      : prism.languages[language]
  if (!grammar) return {}
  const result: SyntaxResult = {}
  let remaining = input.light ? 12000 : 24000
  for (const side of ['new', 'old'] as const) {
    const lines = input[side]
    if (!lines) continue
    const output: Tokens[] = Array.from({ length: lines.length }, () => [])
    result[side] = output
    let indices: number[] = []
    function flush() {
      if (!indices.length) return
      const code = indices.map((i) => lines![i]).join('\n')
      let row = 0,
        col = 0
      function visit(token: TokenStream, tone?: Tone) {
        if (typeof token !== 'string') {
          if (Array.isArray(token)) for (const child of token) visit(child, tone)
          else {
            const aliases = typeof token.alias === 'string' ? [token.alias] : (token.alias ?? [])
            let tokenTone = tones.get(token.type)
            for (const alias of aliases) tokenTone ??= tones.get(alias)
            visit(token.content, tokenTone ?? tone)
          }
          return
        }
        for (let start = 0; start < token.length;) {
          const newline = token.indexOf('\n', start)
          const end = newline < 0 ? token.length : newline
          const width = end - start
          if (width && tone) {
            const list = output[indices[row]]
            if (--remaining < 0 || list.length >= 160)
              throw new RangeError('Syntax preview too dense')
            list.push([col, col + width, tone])
          }
          if (newline < 0) {
            col += width
            break
          }
          row++
          col = 0
          start = newline + 1
        }
      }
      // Run language hooks (including markup templating) without producing HTML.
      const env = { code, grammar, language }
      prism.hooks.run('before-tokenize', env)
      const stream = { ...env, tokens: prism.tokenize(env.code, env.grammar) }
      prism.hooks.run('after-tokenize', stream)
      visit(stream.tokens)
      indices = []
    }
    for (const [i, line] of lines.entries()) {
      if (line === undefined) flush()
      else if (line !== null) indices.push(i)
    }
    flush()
  }
  return result
}
