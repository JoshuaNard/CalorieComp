import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTO_SYNC_CHECK_MS } from '../autoSync'
import { useToday } from './useToday'

describe('useToday', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59, 50))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('moves on to the new day after midnight', () => {
    const { result } = renderHook(() => useToday())
    expect(result.current).toMatchObject({ today: '2026-03-10', date: '2026-03-10' })
    act(() => vi.advanceTimersByTime(AUTO_SYNC_CHECK_MS))
    expect(result.current).toMatchObject({ today: '2026-03-11', date: '2026-03-11' })
  })

  it('stays on an older day that is being viewed', () => {
    const { result } = renderHook(() => useToday())
    act(() => result.current.setDate('2026-03-01'))
    act(() => vi.advanceTimersByTime(AUTO_SYNC_CHECK_MS))
    expect(result.current).toMatchObject({ today: '2026-03-11', date: '2026-03-01' })
  })
})
