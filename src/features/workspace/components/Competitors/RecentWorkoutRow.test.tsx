import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RecentWorkoutRow } from './RecentWorkoutRow'

const workout = { id: '1', date: '2026-12-14', type: 'RUNNING', minutes: 32, calories: 310, distance: 5.2 }

describe('RecentWorkoutRow', () => {
  it('shows the workout, its results and its day', () => {
    render(<RecentWorkoutRow workout={workout}/>)
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByText('32 min · 310 kcal · 5.2 km')).toBeInTheDocument()
    expect(screen.getByText(/^Mon/)).toHaveAttribute('datetime', '2026-12-14')
  })

  it('uses the start time when it is known, and says when there are no results', () => {
    const startedAt = '2026-12-14T15:00:00Z'

    const withoutResults = { ...workout, minutes: null, calories: null, distance: null, started_at: startedAt }
    const { container } = render(<RecentWorkoutRow workout={withoutResults}/>)
    expect(container.querySelector('time')).toHaveAttribute('datetime', startedAt)
    expect(screen.getByText('No results recorded')).toBeInTheDocument()
  })
})
