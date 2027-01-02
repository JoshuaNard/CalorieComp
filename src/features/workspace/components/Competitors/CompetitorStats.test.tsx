import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { goals, participant } from '@/test/competition'
import { CompetitorStats } from './CompetitorStats'

describe('CompetitorStats', () => {
  it('shows each shared total with its share of the goal', () => {
    render(<CompetitorStats person={participant('maya', { steps: 350, check_ins: 2 })} goals={goals}/>)
    expect(screen.getByText('50% of goal')).toBeInTheDocument()
    expect(screen.getAllByText('—')).toHaveLength(4)
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('marks totals that are not shared as private, even if a value is present', () => {
    render(<CompetitorStats person={participant('maya', { steps: 350, sleep: 21, share_extended_progress: false })} goals={goals}/>)
    expect(screen.getAllByText('Private')).toHaveLength(4)
    expect(screen.queryByText('21')).not.toBeInTheDocument()
  })
})
