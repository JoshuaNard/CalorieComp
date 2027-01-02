export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'caloriecomp-theme'
export const DARK_QUERY = '(prefers-color-scheme: dark)'

export function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export function savedPreference(): ThemePreference {
  const saved = window.localStorage.getItem(THEME_KEY)
  return isPreference(saved) ? saved : 'system'
}

export function systemTheme(): ResolvedTheme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}
