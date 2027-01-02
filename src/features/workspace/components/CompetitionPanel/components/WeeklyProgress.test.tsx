import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fullMarks, goals, participant } from '@/test/competition'
import { WeeklyProgress } from './WeeklyProgress'

describe('WeeklyProgress', () => {
  it('shows your rank, goals reached and progress toward each', () => {
    const you = participant('alex', { is_you: true, steps: 700, sleep: 35, check_ins: 4 })

    render(
      <WeeklyProgress
        you={you}
        participants={[you, participant('maya', fullMarks), participant('ben')]}
        goals={goals}/>,
    )

    expect(screen.getByText('1 of 5 weekly goals reached')).toBeInTheDocument()
    expect(screen.getByText('#2')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()
  })

  it('celebrates reaching every goal', () => {
    const you = participant('alex', { is_you: true, ...fullMarks })

    render(
      <WeeklyProgress
        you={you}
        participants={[you]}
        goals={goals}/>,
    )

    expect(screen.getByText('You reached every goal this week.')).toBeInTheDocument()
  })
})
