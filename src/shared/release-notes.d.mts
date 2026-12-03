export type ReleaseNotesLanguages = { en: string; zh: string }
export function releaseNotesLanguages(value: unknown): ReleaseNotesLanguages
export function selectReleaseNotes(value: unknown, locale: string): string
export function bilingualReleaseBody(notes: ReleaseNotesLanguages): string
