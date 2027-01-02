import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { day, goals, participant } from '@/test/competition'
import { DailyComparison } from './DailyComparison'

const you = participant('alex', { is_you: true, days: [day('2026-12-14', { steps: 50, sleep: 8 })] })

describe('DailyComparison', () => {
  it('compares each day with yours and switches metric', () => {
    const person = participant('maya', { days: [day('2026-12-14', { steps: 200, sleep: 7 })] })

    render(
      <DailyComparison
        person={person}
        you={you}
        goals={goals}/>,
    )

    expect(screen.getByTitle(/200 steps · you 50$/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }))
    expect(screen.getByTitle(/7 hr · you 8$/)).toBeInTheDocument()
  })

  it('starts on a metric the person shares, and explains one they do not', () => {
    render(
      <DailyComparison
        person={participant('maya', { sharing: false })}
        you={you}
        goals={goals}/>,
    )

    expect(screen.getByRole('button', { name: 'Move' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Steps' }))
    expect(screen.getByText("maya isn't sharing steps.")).toBeInTheDocument()
  })

  it('does not compare you with yourself', () => {
    render(
      <DailyComparison
        person={you}
        you={you}
        goals={goals}/>,
    )

    expect(screen.getByTitle(/50 steps$/)).toBeInTheDocument()
  })
})
