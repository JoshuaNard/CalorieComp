import { theme as antdTheme } from 'antd'
import type { ThemeConfig } from 'antd'
import type { ResolvedTheme } from './themePreference'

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

export const antThemes: Record<ResolvedTheme, ThemeConfig> = {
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
