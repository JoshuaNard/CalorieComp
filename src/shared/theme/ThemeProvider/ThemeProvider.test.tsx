import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ThemeProvider } from '@/shared/theme/ThemeProvider/ThemeProvider'

describe('ThemeProvider', () => {
  it('applies the light theme and removes a saved dark preference', () => {
    document.documentElement.classList.add('dark')
    window.localStorage.setItem('caloriecomp-theme', 'dark')

    render(<ThemeProvider><p>CalorieComp</p></ThemeProvider>)

    expect(document.documentElement).not.toHaveClass('dark')
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(screen.getByText('CalorieComp')).toBeInTheDocument()
    expect(window.localStorage.getItem('caloriecomp-theme')).toBeNull()
  })
})
