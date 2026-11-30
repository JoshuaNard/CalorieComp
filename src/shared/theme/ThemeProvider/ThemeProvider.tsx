import { ConfigProvider } from 'antd'
import type { ThemeConfig } from 'antd'
import { useEffect } from 'react'
import type { ReactNode } from 'react'

const antTheme: ThemeConfig = {
  token: {
    colorPrimary: '#0b57d0',
    colorText: '#17212b',
    colorTextSecondary: '#455563',
    colorBgLayout: '#edf3f8',
    colorBgContainer: '#ffffff',
    colorBorder: '#aab9c7',
    colorBorderSecondary: '#dce5ed',
    colorSuccess: '#167141',
    colorError: '#b3261e',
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

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.classList.remove('dark')
    document.documentElement.dataset.theme = 'light'
    window.localStorage.removeItem('caloriecomp-theme')
  }, [])

  return <ConfigProvider theme={antTheme}>{children}</ConfigProvider>
}
