import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { MetricChoice, Participant } from '../competitionGoals'
import { fullMarks, goals, participant } from '@/test/competition'
import { Leaderboard } from './Leaderboard'

const you = participant('alex', { is_you: true, steps: 900 })

function renderBoard(participants: Participant[], selected: MetricChoice = 'overall') {
  const actions = { onSelect: vi.fn(), onOpen: vi.fn(), onChooseCompetitors: vi.fn() }

  render(
    <Leaderboard
      participants={participants}
      goals={goals}
      selected={selected}
      {...actions}/>,
  )

  return actions
}

const order = () => screen.getAllByTitle(/week$/).map(row => row.getAttribute('title'))

describe('Leaderboard', () => {
  it('ranks by overall score, with people who have no data last', () => {
    renderBoard([participant('ben'), you, participant('maya', fullMarks)])
    expect(order()).toEqual(["View maya's week", 'View your week', "View ben's week"])
    expect(screen.getByText(/Each goal contributes up to 20 points/)).toBeInTheDocument()
  })

  it('ranks by one metric, and gives a tie the same rank', () => {
    renderBoard([participant('zoe', { steps: 900 }), participant('maya', fullMarks), you], 'steps')
    expect(order()).toEqual(['View your week', "View zoe's week", "View maya's week"])
    expect(screen.getAllByTitle(/week$/).map(row => row.querySelector('.competition-rank')!.textContent)).toEqual(['1', '1', '3'])
  })

  it('changes metric and invites friends when you are alone', () => {
    const { onSelect, onChooseCompetitors } = renderBoard([you])
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }))
    expect(onSelect).toHaveBeenCalledWith('sleep')
    fireEvent.click(screen.getByRole('button', { name: 'Add friends' }))
    expect(onChooseCompetitors).toHaveBeenCalledOnce()
  })
})
