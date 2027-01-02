import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { runningWorkout } from '@/test/workout'
import { useWorkoutButton } from './useWorkoutButton'

describe('useWorkoutButton', () => {
  it('begins a workout when none is in progress', () => {
    const { result } = renderHook(() => useWorkoutButton())
    act(() => result.current.press())
    expect(result.current).toMatchObject({ starting: true, open: false })
  })

  it('opens the workout in progress instead of starting another', () => {
    const { result } = renderHook(() => useWorkoutButton())
    act(() => result.current.setActive(runningWorkout))
    act(() => result.current.press())
    expect(result.current).toMatchObject({ starting: false, open: true })
  })
})
