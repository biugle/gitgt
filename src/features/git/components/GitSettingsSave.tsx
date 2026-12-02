import { createContext, useContext, useEffect, useId, useRef } from 'react'
export type SettingsSaveAction = () => Promise<unknown>
export const GitSettingsSaveContext = createContext<
  ((id: string, action: SettingsSaveAction) => () => void) | null
>(null)
/** A top-level configuration tab owns one fixed Save/Close footer. Cards only edit drafts. */
export function SettingsSave({ action }: { action: SettingsSaveAction }) {
  const register = useContext(GitSettingsSaveContext),
    id = useId(),
    current = useRef(action)
  current.current = action
  useEffect(() => register?.(id, () => current.current()), [register, id])
  return null
}
