const text = (value) => (typeof value === 'string' ? value.slice(0, 16000).trim() : '')

export function releaseNotesLanguages(value) {
  const raw = value && typeof value === 'object' ? value : {}
  const variants =
    raw.notesByLanguage && typeof raw.notesByLanguage === 'object' ? raw.notesByLanguage : {}
  const body = typeof raw.notes === 'string' ? raw.notes.slice(0, 40000).replace(/\r\n/g, '\n') : ''
  const sections = {}
  for (const match of body.matchAll(
    /<!--\s*gitgt-notes:(zh|en)\s*-->\s*\n([\s\S]*?)\n\s*<!--\s*\/gitgt-notes:\1\s*-->/g,
  ))
    sections[match[1]] = text(match[2])
  return {
    en: text(variants.en) || sections.en || text(body),
    zh: text(variants.zh) || sections.zh || '',
  }
}

export function selectReleaseNotes(value, locale) {
  const notes = releaseNotesLanguages(value)
  return /^zh(?:-|_|$)/i.test(locale) ? notes.zh || notes.en : notes.en
}

export function bilingualReleaseBody(notes) {
  return ['zh', 'en']
    .map(
      (language) =>
        `## ${language === 'zh' ? '中文' : 'English'}\n\n<!-- gitgt-notes:${language} -->\n${text(notes[language])}\n<!-- /gitgt-notes:${language} -->`,
    )
    .join('\n\n')
}
