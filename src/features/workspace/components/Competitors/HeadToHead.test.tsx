import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { goals, participant } from '@/test/competition'
import { HeadToHead } from './HeadToHead'

describe('HeadToHead', () => {
  it('says who leads each metric', () => {
    const you = participant('alex', { is_you: true, steps: 300, workouts: 50, sleep: 40 })
    const person = participant('maya', { steps: 400, workouts: 30, sleep: 40 })

    render(
      <HeadToHead
        person={person}
        you={you}
        goals={goals}/>,
    )

    expect(screen.getByText('They lead by 100 steps')).toBeInTheDocument()
    expect(screen.getByText('You lead by 20 min')).toBeInTheDocument()
    expect(screen.getByText('Even')).toBeInTheDocument()
    expect(screen.getAllByText('No data')).toHaveLength(2)
  })

  it('does not show values that are not shared', () => {
    render(
      <HeadToHead
        person={participant('maya', { steps: 400, sharing: false })}
        you={participant('alex', { is_you: true, steps: 300 })}
        goals={goals}/>,
    )

    expect(screen.getByText('Not shared')).toBeInTheDocument()
    expect(screen.queryByText('400')).not.toBeInTheDocument()
  })
})
