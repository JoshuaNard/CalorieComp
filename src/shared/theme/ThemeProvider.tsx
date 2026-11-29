import { createContext, useContext, useEffect } from 'react'
import type { ReactNode } from 'react'

type ThemeContextValue = { theme: 'dark' }
const ThemeContext = createContext<ThemeContextValue>({ theme: 'dark' })

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.classList.add('dark')
    document.documentElement.dataset.theme = 'dark'
    localStorage.removeItem('caloriecomp-theme')
  }, [])

  return <ThemeContext.Provider value={{ theme: 'dark' }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}
