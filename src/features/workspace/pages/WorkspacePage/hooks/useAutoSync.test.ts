import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTO_SYNC_CHECK_MS } from '../autoSync'
import { useAutoSync } from './useAutoSync'

describe('useAutoSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('checks at once, regularly, and on coming back to the app, until it closes', () => {
    const syncIfDue = vi.fn()
    const { unmount } = renderHook(() => useAutoSync(true, syncIfDue))
    expect(syncIfDue).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(AUTO_SYNC_CHECK_MS)
    expect(syncIfDue).toHaveBeenCalledTimes(2)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(syncIfDue).toHaveBeenCalledTimes(3)
    unmount()
    vi.advanceTimersByTime(AUTO_SYNC_CHECK_MS)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(syncIfDue).toHaveBeenCalledTimes(3)
  })

  it('does nothing without a source to sync from', () => {
    const syncIfDue = vi.fn()
    renderHook(() => useAutoSync(false, syncIfDue))
    vi.advanceTimersByTime(AUTO_SYNC_CHECK_MS)
    expect(syncIfDue).not.toHaveBeenCalled()
  })
})
