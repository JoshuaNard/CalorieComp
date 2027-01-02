import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { metrics } from '../competitionGoals'
import { fullMarks, goals, participant } from '@/test/competition'
import { LeaderboardRow } from './LeaderboardRow'

const steps = metrics.find(metric => metric.key === 'steps')!

function renderRow(props: Partial<ComponentProps<typeof LeaderboardRow>>) {
  const onOpen = vi.fn()

  render(
    <LeaderboardRow
      person={participant('maya', fullMarks)}
      rank={1}
      value={100}
      goals={goals}
      onOpen={onOpen}
      {...props}/>,
  )

  return onOpen
}

describe('LeaderboardRow', () => {
  it('shows an overall score and opens the person', () => {
    const onOpen = renderRow({})
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText('5 goals reached')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle("View maya's week"))
    expect(onOpen).toHaveBeenCalledWith('maya')
  })

  it('shows one metric against its goal', () => {
    renderRow({ metric: steps, value: 350 })
    expect(screen.getByText('350 steps')).toBeInTheDocument()
    expect(screen.getByText('50% of goal')).toBeInTheDocument()
  })

  it('tells missing data from data that is not shared', () => {
    renderRow({ person: participant('maya'), value: null })
    expect(screen.getByText('No synced data')).toBeInTheDocument()
    renderRow({ person: participant('ben', { sharing: false }), metric: steps, value: null })
    expect(screen.getByText('Sharing is off')).toBeInTheDocument()
  })
})
