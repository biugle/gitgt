import {
  identifier as productIdentifier,
  preferences as productPreferences,
} from '../../app.config.json'
const MAX_SETTINGS_BYTES = productPreferences.maxBytes

export function pickBrowserFile(): Promise<unknown | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.hidden = true
    input.addEventListener(
      'cancel',
      () => {
        input.remove()
        resolve(null)
      },
      { once: true },
    )
    input.addEventListener(
      'change',
      async () => {
        const file = input.files?.[0]
        input.remove()
        if (!file) {
          resolve(null)
          return
        }
        try {
          if (file.size > MAX_SETTINGS_BYTES) throw new Error('Settings file is too large')
          resolve(JSON.parse(await file.text()))
        } catch (error) {
          reject(error)
        }
      },
      { once: true },
    )
    document.body.append(input)
    input.click()
  })
}

export function exportBrowserSettings(json: string): boolean {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const anchor = window.document.createElement('a')
  anchor.href = url
  anchor.download = `${productIdentifier}-settings.json`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}
