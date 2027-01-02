import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useSection } from './useSection'

describe('useSection', () => {
  afterEach(() => window.history.replaceState({}, '', '/'))

  it('starts on the overview, and opens a tab at the top', () => {
    const { result } = renderHook(() => useSection())
    expect(result.current.section).toBe('overview')
    act(() => result.current.openSection('friends'))
    expect(result.current.section).toBe('friends')
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0)
  })

  it('starts on the competition from a workout reminder', () => {
    window.history.replaceState({}, '', '/?checkin=4')
    expect(renderHook(() => useSection()).result.current.section).toBe('competition')
  })
})
