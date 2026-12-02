;(() => {
  const root = document.documentElement
  const systemDark = matchMedia('(prefers-color-scheme: dark)').matches
  const id = document.querySelector('meta[name="appbox-id"]')?.content || 'appbox'
  const mode = (value) => (['system', 'light', 'dark'].includes(value) ? value : undefined)
  const read = (key) => {
    try {
      return localStorage.getItem(id + key)
    } catch {
      return null
    }
  }
  const object = (value) => {
    try {
      const parsed = value && value.length <= 131072 ? JSON.parse(value) : undefined
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  const cache = object(read('.appearance'))
  const preferences = object(read('.preferences'))
  const appearance =
    mode(preferences.appearance) ||
    mode(preferences.theme) ||
    mode(cache.mode) ||
    mode(cache.appearance) ||
    mode(read('.theme')) ||
    'system'
  const dark = appearance === 'system' ? systemDark : appearance === 'dark'
  const slot = dark ? 'themeDark' : 'themeLight'
  const selected = preferences[slot] || cache[slot]
  const keys = [
    'bg',
    'panel',
    'panel-alt',
    'border',
    'fg',
    'muted',
    'accent',
    'accent-fg',
    'hover',
    'active',
    'selection',
    'success',
    'warning',
    'danger',
    'activity-bar',
    'title-bar',
    'tab-bar',
    'status-bar',
    'tab',
    'shadow',
  ]
  const color = /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d\s.,%]+\))$/i
  const cached =
    typeof cache.id === 'string' &&
    /^[\w-]{1,100}$/.test(cache.id) &&
    cache.dark === dark &&
    (!selected || selected === cache.id) &&
    cache.vars &&
    typeof cache.vars === 'object' &&
    keys.every((key) => {
      const value = cache.vars['--c-' + key]
      return typeof value === 'string' && value.length <= 64 && color.test(value)
    })
  root.dataset.theme = cached
    ? cache.id === 'tide'
      ? 'default-light'
      : cache.id
    : dark
      ? 'dark-modern'
      : 'default-light'
  root.dataset.scheme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
  if (cached) for (const key of keys) root.style.setProperty('--c-' + key, cache.vars['--c-' + key])
})()
