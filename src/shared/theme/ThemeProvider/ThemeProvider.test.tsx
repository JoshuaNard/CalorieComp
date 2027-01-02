import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ThemeProvider } from '@/shared/theme/ThemeProvider/ThemeProvider'
import { useTheme } from '@/shared/theme/ThemeProvider/useTheme'

function Probe() {
  const { preference, resolved, setPreference } = useTheme()
  return (
    <>
      <p>{preference}:{resolved}</p>
      <button type="button" onClick={() => setPreference('dark')}>Dark</button>
      <button type="button" onClick={() => setPreference('system')}>Device</button>
    </>
  )
}

describe('ThemeProvider', () => {
  afterEach(() => { delete document.documentElement.dataset.theme })

  it('uses the light theme when nothing is saved and the device is light', () => {
    render(<ThemeProvider><Probe/></ThemeProvider>)
    expect(screen.getByText('system:light')).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('applies a saved dark preference', () => {
    window.localStorage.setItem('caloriecomp-theme', 'dark')
    render(<ThemeProvider><Probe/></ThemeProvider>)
    expect(screen.getByText('dark:dark')).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })

  it('remembers a chosen theme on the device and forgets it when following the device again', () => {
    render(<ThemeProvider><Probe/></ThemeProvider>)
    act(() => screen.getByRole('button', { name: 'Dark' }).click())
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('caloriecomp-theme')).toBe('dark')
    act(() => screen.getByRole('button', { name: 'Device' }).click())
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(window.localStorage.getItem('caloriecomp-theme')).toBeNull()
  })

  it('ignores an unknown saved value', () => {
    window.localStorage.setItem('caloriecomp-theme', 'neon')
    render(<ThemeProvider><Probe/></ThemeProvider>)
    expect(screen.getByText('system:light')).toBeInTheDocument()
  })
})
