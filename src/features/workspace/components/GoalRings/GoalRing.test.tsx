import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GoalRing } from './GoalRing'

describe('GoalRing', () => {
  it('fills to the given percent and shows its content', () => {
    const { container } = render(<GoalRing percent={40} color="red">40%</GoalRing>)
    const ring = container.querySelector<HTMLElement>('.competition-ring')!
    expect(ring.style.getPropertyValue('--ring-percent')).toBe('40%')
    expect(ring.style.getPropertyValue('--ring-color')).toBe('red')
    expect(screen.getByText('40%')).toBeInTheDocument()
  })
})
