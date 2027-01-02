import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { fullMarks, goals, participant } from '@/test/competition'
import { CompetitorCard } from './CompetitorCard'

const you = participant('alex', { is_you: true, steps: 700 })

function renderCard(person: Participant, onOpen = vi.fn()) {
  render(
    <CompetitorCard
      person={person}
      participants={[you, person]}
      goals={goals}
      onOpen={onOpen}/>,
  )

  return onOpen
}

describe('CompetitorCard', () => {
  it('shows rank, points and the gap to you, and opens the details', () => {
    const onOpen = renderCard(participant('maya', { ...fullMarks, check_ins: 3 }))
    expect(screen.getByText('#1 overall · 100 pts')).toBeInTheDocument()
    expect(screen.getByText('80 pts ahead of you')).toHaveClass('competition-gap-ahead')
    expect(screen.getByText('3')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: "Open maya's competition details" }))
    expect(onOpen).toHaveBeenCalledWith('maya')
  })

  it('hides totals that are not shared', () => {
    renderCard(participant('maya', { sharing: false, share_extended_progress: false }))
    expect(screen.getAllByLabelText('Not shared')).toHaveLength(5)
    expect(screen.getByText('Sharing is off')).toBeInTheDocument()
    expect(screen.getByText('Unranked · — pts')).toBeInTheDocument()
  })

  it('says when someone who shares has no data yet', () => {
    renderCard(participant('maya'))
    expect(screen.getByText('No synced data yet')).toBeInTheDocument()
  })
})
