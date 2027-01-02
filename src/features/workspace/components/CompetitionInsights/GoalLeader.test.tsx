import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { metrics } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { participant } from '@/test/competition'
import { GoalLeader } from './GoalLeader'

const steps = metrics.find(metric => metric.key === 'steps')!

describe('GoalLeader', () => {
  it('names the highest total and gives you a medal when it is yours', () => {
    const people = [participant('alex', { is_you: true, steps: 500 }), participant('maya', { steps: 400 })]
    render(<GoalLeader metric={steps} participants={people}/>)
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByText('500 steps')).toBeInTheDocument()
    expect(screen.getByLabelText('You lead this goal')).toBeInTheDocument()
  })

  it('ignores totals that are not shared', () => {
    render(<GoalLeader metric={steps} participants={[participant('maya', { steps: 400, sharing: false })]}/>)
    expect(screen.getByText('No data')).toBeInTheDocument()
    expect(screen.queryByText('maya')).not.toBeInTheDocument()
  })
})
