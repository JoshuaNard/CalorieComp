import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MetricFilters } from './MetricFilters'

describe('MetricFilters', () => {
  it('marks the selected metric and reports a new choice', () => {
    const onSelect = vi.fn()

    render(
      <MetricFilters
        label="Pace metric"
        selected="steps"
        onSelect={onSelect}/>,
    )

    expect(screen.getByRole('group', { name: 'Pace metric' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Steps' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Rest' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }))
    expect(onSelect).toHaveBeenCalledWith('sleep')
  })
})
