import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { goals, participant } from '@/test/competition'
import { ActivityRings } from './ActivityRings'

describe('ActivityRings', () => {
  it('draws a ring for each goal, capped at full, and describes overall progress', () => {
    const { container } = render(<ActivityRings person={participant('maya', { calories: 1400, steps: 350 })} goals={goals}/>)
    const rings = [...container.querySelectorAll<HTMLElement>('.competition-nested-ring')]
    expect(rings.map(ring => ring.style.getPropertyValue('--ring-percent'))).toEqual(['100%', '0%', '0%', '50%', '0%'])
    expect(screen.getByLabelText('Overall goal progress: 30 percent')).toBeInTheDocument()
  })

  it('shows a trophy only at the small size', () => {
    const person = participant('maya')
    const { container, rerender } = render(<ActivityRings person={person} goals={goals}/>)
    expect(container.querySelector('.competition-rings-score')).toBeNull()

    rerender(
      <ActivityRings
        person={person}
        goals={goals}
        small/>,
    )

    expect(container.querySelector('.competition-rings-score')).not.toBeNull()
  })
})
