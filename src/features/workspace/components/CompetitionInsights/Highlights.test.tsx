import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { day, fullMarks, goals, participant } from '@/test/competition'
import { Highlights } from './Highlights'

const you = participant('alex', {
  is_you: true, steps: 700, check_ins: 4, days: [day('2026-12-14', { steps: 300 }), day('2026-12-15', { steps: 400, workouts: 30 })],
})

describe('Highlights', () => {
  it('shows the gap to the next person, your best day, workouts and check-ins', () => {
    render(
      <Highlights
        participants={[you, participant('maya', fullMarks)]}
        goals={goals}
        selected="overall"/>,
    )

    expect(screen.getByText('80 pts')).toBeInTheDocument()
    expect(screen.getByText('behind #1')).toBeInTheDocument()
    expect(screen.getByText(/Tue Dec 15/)).toBeInTheDocument()
    expect(screen.getByText('1/7')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })

  it('says when you are leading, or have nobody to compete with', () => {
    const { rerender } = render(
      <Highlights
        participants={[you, participant('maya')]}
        goals={goals}
        selected="overall"/>,
    )

    expect(screen.getByText('Leading')).toBeInTheDocument()

    rerender(
      <Highlights
        participants={[you]}
        goals={goals}
        selected="overall"/>,
    )

    expect(screen.getByText('Add competitors')).toBeInTheDocument()
  })
})
