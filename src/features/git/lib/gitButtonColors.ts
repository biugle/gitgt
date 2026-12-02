import { gitLaneForeground } from './gitGraphColors'

/** One palette update supplies contrasting normal/hover text for all filled Git actions. */
export function gitButtonColors(color: string) {
  const hex = color.trim().replace(/^#/, '')
  const full = hex.length === 3 ? [...hex].map((value) => value + value).join('') : hex
  const hover = /^[a-f0-9]{6}$/i.test(full)
    ? '#' +
      [0, 2, 4]
        .map((offset) =>
          Math.round(parseInt(full.slice(offset, offset + 2), 16) * 0.92)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    : color
  return {
    background: color,
    foreground: gitLaneForeground(color),
    hover,
    hoverForeground: gitLaneForeground(hover),
  }
}

export function applyGitButtonColors(host: HTMLElement): void {
  const style = getComputedStyle(document.documentElement)
  for (const key of ['accent', 'danger'] as const) {
    const colors = gitButtonColors(style.getPropertyValue(`--c-${key}`))
    host.style.setProperty(`--git-${key}-button-bg`, colors.background)
    host.style.setProperty(`--git-${key}-button-fg`, colors.foreground)
    host.style.setProperty(`--git-${key}-button-hover`, colors.hover)
    host.style.setProperty(`--git-${key}-button-hover-fg`, colors.hoverForeground)
  }
}
