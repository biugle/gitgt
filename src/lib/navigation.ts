export type Page = 'welcome' | 'repository' | 'settings' | 'hosted'
export type Section = 'appearance' | 'general' | 'ai' | 'configuration' | 'about'
export function routeFromHash(hash: string): { page: Page; section: Section } {
  const [page, section] = hash.replace(/^#\/?/, '').split('/')
  return {
    page: page === 'hosted' || page === 'settings' || page === 'repository' ? page : 'welcome',
    section:
      section === 'general' ||
      section === 'ai' ||
      section === 'configuration' ||
      section === 'about'
        ? section
        : 'appearance',
  }
}
