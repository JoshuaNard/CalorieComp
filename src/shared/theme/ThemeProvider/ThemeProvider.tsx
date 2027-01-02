import { ConfigProvider } from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { antThemes } from './antThemes'
import { DARK_QUERY, THEME_KEY, isPreference, savedPreference, systemTheme } from './themePreference'
import type { ResolvedTheme, ThemePreference } from './themePreference'
import { ThemeContext } from './useTheme'

/** Browser chrome colors, matching --background in global.css. */
const CHROME_COLORS: Record<ResolvedTheme, string> = { light: '#edf3f8', dark: '#11151d' }

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(savedPreference)
  const [system, setSystem] = useState(systemTheme)
  const resolved = preference === 'system' ? system : preference

  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY)
    if (!query) return
    const update = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolved
    root.style.colorScheme = resolved
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME_COLORS[resolved])
  }, [resolved])

  const setPreference = useCallback((next: ThemePreference) => {
    if (!isPreference(next)) return
    // Kept on the device too, so the right theme shows before the account loads.
    if (next === 'system') window.localStorage.removeItem(THEME_KEY)
    else window.localStorage.setItem(THEME_KEY, next)
    setPreferenceState(next)
  }, [])

  const value = useMemo(() => ({ preference, resolved, setPreference }), [preference, resolved, setPreference])

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider theme={antThemes[resolved]}>{children}</ConfigProvider>
    </ThemeContext.Provider>
  )
}
