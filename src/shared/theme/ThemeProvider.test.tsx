import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ThemeToggle from './ThemeToggle'
import { ThemeProvider } from './ThemeProvider'

describe('ThemeProvider', () => {
  it('enforces dark mode and removes a saved light preference', () => {
    localStorage.setItem('caloriecomp-theme', 'light')
    render(<ThemeProvider><ThemeToggle/></ThemeProvider>)
    expect(document.documentElement).toHaveClass('dark')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(screen.getByLabelText('Dark mode enabled')).toBeInTheDocument()
    expect(localStorage.getItem('caloriecomp-theme')).toBeNull()
  })
})
