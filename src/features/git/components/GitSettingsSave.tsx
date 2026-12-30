import { createContext, useContext, useEffect, useId, useRef } from 'react'
export type SettingsSaveAction = () => Promise<boolean | 'cancelled' | { error: string }>
export const GitSettingsSaveContext = createContext<
  ((id: string, action: SettingsSaveAction) => () => void) | null
>(null)
/** The configuration window saves all edited, visited sections through one footer. */
export function SettingsSave({ action, draft }: { action: SettingsSaveAction; draft?: string }) {
  const register = useContext(GitSettingsSaveContext),
    id = useId(),
    current = useRef({ action, draft }),
    saved = useRef(draft)
  current.current = { action, draft }
  useEffect(
    () =>
      register?.(id, async () => {
        const value = current.current
        if (value.draft !== undefined && value.draft === saved.current) return true
        const result = await value.action()
        if (result === true) saved.current = value.draft
        return result
      }),
    [register, id],
  )
  return null
}
