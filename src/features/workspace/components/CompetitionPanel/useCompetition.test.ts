import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fullMarks, goals, participant } from '@/test/competition'
import { mockApi } from '@/test/api'
import { useCompetition } from './useCompetition'

const competition = {
  ...goals, friends: [], share_progress: false, share_extended_progress: false, start: '2026-12-13', end: '2026-12-19',
  participants: [participant('alex', { is_you: true, ...fullMarks })],
  view: { sections: [], feed_scope: 'friends', metric: 'sleep' },
}

describe('useCompetition', () => {
  it('loads with the saved default metric, and keeps a later choice when it reloads', async () => {
    const { sent } = mockApi({ 'GET /competition/': competition })
    const { result, rerender } = renderHook(({ version }) => useCompetition('token', version), { initialProps: { version: 0 } })
    await waitFor(() => expect(result.current.selected).toBe('sleep'))
    act(() => result.current.setSelected('steps'))
    rerender({ version: 1 })
    await waitFor(() => expect(sent('/competition/')).toHaveLength(2))
    await waitFor(() => expect(result.current.busy).toBe(false))
    expect(result.current.selected).toBe('steps')
  })

  it('saves a new layout and applies its default metric', async () => {
    const { sent } = mockApi({ 'GET /competition/': competition, 'PUT /competition/': competition })
    const { result } = renderHook(() => useCompetition('token'))
    await waitFor(() => expect(result.current.competition).not.toBeNull())
    act(() => result.current.setSelected('steps'))

    await act(async () => {
      const { sections, ...rest } = competition.view
      expect(await result.current.load({ ...competition, view: { ...rest, sections, feed_scope: 'friends', metric: 'sleep' } })).toBe(true)
    })

    expect(sent('/competition/').at(-1)).toMatchObject({ view: { metric: 'sleep' } })
    expect(result.current.selected).toBe('sleep')
  })

  it('reports a failure', async () => {
    mockApi({ 'GET /competition/': new Error('Competition is down') })
    const { result } = renderHook(() => useCompetition('token'))
    await waitFor(() => expect(result.current.error).toBe('Competition is down'))
    expect(result.current).toMatchObject({ competition: null, busy: false })
  })
})
