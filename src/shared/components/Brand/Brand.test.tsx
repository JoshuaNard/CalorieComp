import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Brand } from '@/shared/components/Brand/Brand'

describe('Brand', () => {
  it('renders the CalorieComp home link', () => {
    render(<Brand />)
    expect(screen.getByRole('link', { name: 'calorie comp' })).toBeInTheDocument()
  })
})
