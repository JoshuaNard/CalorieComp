import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { metrics } from '../competitionGoals'
import { GoalCard } from './GoalCard'

const steps = metrics.find(metric => metric.key === 'steps')!

function renderCard(value: number | null) {
  const onSelect = vi.fn()

  render(
    <GoalCard
      metric={steps}
      value={value}
      goal={700}
      selected={false}
      onSelect={onSelect}/>,
  )

  return onSelect
}

describe('GoalCard', () => {
  it('shows progress toward the goal and can be selected', () => {
    const onSelect = renderCard(350)
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.getByText('Goal 700 steps')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { pressed: false }))
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('swaps the percentage for a check once the goal is reached', () => {
    renderCard(900)
    expect(screen.getByText('900')).toBeInTheDocument()
    expect(screen.queryByText('100%')).not.toBeInTheDocument()
  })

  it('shows a dash without data', () => {
    renderCard(null)
    expect(screen.getAllByText('—')).toHaveLength(2)
  })
})
