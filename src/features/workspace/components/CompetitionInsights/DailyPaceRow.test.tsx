import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { metrics } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { day, participant } from '@/test/competition'
import { DailyPaceRow } from './DailyPaceRow'

const steps = metrics.find(metric => metric.key === 'steps')!

function renderRow(person: Participant, onOpen?: (username: string) => void) {
  render(
    <DailyPaceRow
      person={person}
      metric={steps}
      dates={['2026-12-14', '2026-12-15']}
      target={100}
      onOpen={onOpen}/>,
  )
}

describe('DailyPaceRow', () => {
  it('shades each day by its share of the target and opens the person', () => {
    const onOpen = vi.fn()
    renderRow(participant('maya', { days: [day('2026-12-14', { steps: 60 })] }), onOpen)
    const filled = screen.getByTitle('60 steps')
    expect(filled.style.getPropertyValue('--fill')).toBe('60%')
    expect(filled).toHaveClass('competition-pace-strong')
    expect(screen.getByTitle('No data')).toHaveClass('competition-pace-empty')
    fireEvent.click(screen.getByRole('button', { name: 'maya' }))
    expect(onOpen).toHaveBeenCalledWith('maya')
  })

  it('hides days that are not shared', () => {
    renderRow(participant('maya', { sharing: false, days: [day('2026-12-14', { steps: 60 })] }))
    expect(screen.getAllByTitle('Not shared')).toHaveLength(2)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
