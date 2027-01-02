import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runningWorkout } from '@/test/workout'
import { WorkoutTimer } from './WorkoutTimer'

describe('WorkoutTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-10T18:04:05Z'))
  })

  afterEach(() => vi.useRealTimers())

  it('counts up while the workout runs', () => {
    render(<WorkoutTimer workout={runningWorkout}/>)
    expect(screen.getByText('4:05')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByText('4:07')).toBeInTheDocument()
  })

  it('stands still while paused', () => {
    render(<WorkoutTimer workout={{ ...runningWorkout, paused_at: '2026-03-10T18:03:00Z' }}/>)
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByText('3:00')).toBeInTheDocument()
  })
})
