import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import { runningWorkout } from '@/test/workout'
import { TabBar } from './TabBar'

function renderBar(incomingCount = 0, workout: Workout | null = null) {
  const actions = { onSelect: vi.fn(), onWorkout: vi.fn() }

  render(
    <TabBar
      section="overview"
      name="jordan"
      incomingCount={incomingCount}
      workout={workout}
      {...actions}/>,
  )

  return actions
}

describe('TabBar', () => {
  it('lists the tabs in order, with starting a workout in the middle', () => {
    renderBar()
    const names = screen.getAllByRole('button').map(tab => tab.getAttribute('aria-label') ?? tab.lastElementChild!.textContent)
    expect(names).toEqual(['Overview', 'Competition', 'Start workout', 'Friends', 'Profile'])
    expect(screen.getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens tabs and starts a workout', () => {
    const { onSelect, onWorkout } = renderBar()
    fireEvent.click(screen.getByRole('button', { name: 'Competition' }))
    fireEvent.click(screen.getByRole('button', { name: 'Friends' }))
    fireEvent.click(screen.getByRole('button', { name: 'Profile' }))
    expect(onSelect.mock.calls.flat()).toEqual(['competition', 'friends', 'profile'])
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }))
    expect(onWorkout).toHaveBeenCalledOnce()
  })

  it('shows waiting friend requests and a workout in progress', () => {
    renderBar(1, runningWorkout)
    expect(screen.getByRole('button', { name: 'Friends, 1 pending request' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open workout' })).toBeInTheDocument()
  })
})
