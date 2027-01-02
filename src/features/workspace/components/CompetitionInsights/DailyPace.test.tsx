import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { day, goals, participant } from '@/test/competition'
import { DailyPace } from './DailyPace'

const you = participant('alex', { is_you: true, days: [day('2026-12-14', { steps: 60, sleep: 8 })] })

describe('DailyPace', () => {
  it('shows a row for each competitor and switches metric', () => {
    render(
      <DailyPace
        participants={[you, participant('maya')]}
        goals={goals}
        selected="overall"/>,
    )

    expect(screen.getByRole('table', { name: 'Daily steps' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }))
    expect(screen.getByRole('table', { name: 'Daily sleep' })).toBeInTheDocument()
    expect(screen.getByTitle('8 hr')).toBeInTheDocument()
  })

  it('explains that there is nothing to show before a sync', () => {
    render(
      <DailyPace
        participants={[participant('alex', { is_you: true })]}
        goals={goals}
        selected="sleep"/>,
    )

    expect(screen.getByText(/Daily totals appear after your health data syncs/)).toBeInTheDocument()
  })
})
