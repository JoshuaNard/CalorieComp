import { ConfigProvider, theme as antdTheme } from 'antd'
import type { ThemeConfig } from 'antd'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'
type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'caloriecomp-theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
/** Browser chrome colors, matching --background in global.css. */
const CHROME_COLORS: Record<ResolvedTheme, string> = { light: '#edf3f8', dark: '#11151d' }

const shared: ThemeConfig = {
  token: {
    fontFamily: 'Roboto, Arial, sans-serif',
    borderRadius: 12,
    borderRadiusLG: 24,
    controlHeight: 40,
    controlHeightLG: 44,
  },
  components: {
    Button: { borderRadius: 999, borderRadiusSM: 999, borderRadiusLG: 999 },
  },
}

const antThemes: Record<ResolvedTheme, ThemeConfig> = {
  light: {
    ...shared,
    token: {
      ...shared.token,
      colorPrimary: '#0b57d0',
      colorText: '#17212b',
      colorTextSecondary: '#455563',
      colorBgLayout: '#edf3f8',
      colorBgContainer: '#ffffff',
      colorBorder: '#aab9c7',
      colorBorderSecondary: '#dce5ed',
      colorSuccess: '#167141',
      colorError: '#b3261e',
    },
  },
  dark: {
    ...shared,
    algorithm: antdTheme.darkAlgorithm,
    token: {
      ...shared.token,
      colorPrimary: '#8ab4f8',
      colorTextLightSolid: '#0b1e3d',
      colorText: '#e6e9f2',
      colorTextSecondary: '#a3acbd',
      colorBgLayout: '#11151d',
      colorBgContainer: '#1b2130',
      colorBgElevated: '#222939',
      colorBorder: '#4a5468',
      colorBorderSecondary: '#30384a',
      colorSuccess: '#7fd3a2',
      colorError: '#f28b82',
    },
  },
}

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

function savedPreference(): ThemePreference {
  const saved = window.localStorage.getItem(THEME_KEY)
  return isPreference(saved) ? saved : 'system'
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

type ThemeContextValue = {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (preference: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue>({ preference: 'system', resolved: 'light', setPreference: () => {} })

export function useTheme() {
  return useContext(ThemeContext)
}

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
