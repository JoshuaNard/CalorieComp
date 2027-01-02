import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useHealthView } from './useHealthView'

describe('useHealthView', () => {
  it('syncs the day being viewed', () => {
    const { result, rerender } = renderHook(({ date }) => useHealthView('2026-12-14', date), { initialProps: { date: '2026-12-14' } })
    expect(result.current).toMatchObject({ syncLabel: 'Sync today', syncRange: { start: '2026-12-14', end: '2026-12-14' } })
    rerender({ date: '2026-12-10' })
    expect(result.current).toMatchObject({ syncLabel: 'Sync selected day', syncRange: { start: '2026-12-10', end: '2026-12-10' } })
  })

  it('syncs the period being viewed in trends', () => {
    const { result } = renderHook(() => useHealthView('2026-12-14', '2026-12-14'))
    act(() => result.current.setView('Trends'))
    expect(result.current).toMatchObject({ syncLabel: 'Sync last 7 days', syncRange: { start: '2026-12-08', end: '2026-12-14' } })
    act(() => result.current.setPeriod({ days: 7, page: 1 }))
    expect(result.current).toMatchObject({ syncLabel: 'Sync selected dates', syncRange: { start: '2026-12-01', end: '2026-12-07' } })
  })
})
