import { createContext, useContext } from 'react'
import type { ResolvedTheme, ThemePreference } from './themePreference'

type ThemeContextValue = {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
}

export const ThemeContext = createContext<ThemeContextValue>({ preference: 'system', resolved: 'light', setPreference: () => {} })

export function useTheme() {
  return useContext(ThemeContext)
}
