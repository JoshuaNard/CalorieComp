import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/api'
import { useHealthSync } from './useHealthSync'
import { useStatus } from './useStatus'

const SYNC = '/providers/google-health/sync/'
const steps = { date: '2026-12-14', type: 'steps', value: { countSum: '3000' } }
const range = { start: '2026-12-14', end: '2026-12-14' }

function renderSync(routes: Record<string, unknown> = {}) {
  const api = mockApi({ [`POST ${SYNC}`]: { synced_records: 2 }, 'GET /health-data/': { results: [steps] }, ...routes })
  const onSynced = vi.fn()

  const { result } = renderHook(() => {
    const status = useStatus()
    return { status, ...useHealthSync('token', status, onSynced) }
  })

  return { ...api, onSynced, result }
}

describe('useHealthSync', () => {
  it('loads stored records without syncing or clearing an error on screen', async () => {
    const { result, sent, onSynced } = renderSync()
    act(() => result.current.status.setError('Link failed'))
    await act(() => result.current.loadHealth())
    expect(result.current.records).toEqual([steps])
    expect(result.current.status.error).toBe('Link failed')
    expect(sent(SYNC)).toEqual([])
    expect(onSynced).not.toHaveBeenCalled()
  })

  it('syncs the given dates and reports it', async () => {
    const { result, sent, onSynced } = renderSync()
    await act(() => result.current.loadHealth(range))
    expect(sent(SYNC)).toEqual([range])
    expect(result.current.status).toMatchObject({ busy: false, message: 'Synced 2 daily health records.' })
    expect(onSynced).toHaveBeenCalledOnce()
  })

  it('shows a failed sync only when it was asked for', async () => {
    const { result } = renderSync({ [`POST ${SYNC}`]: new Error('Sync is down') })
    await act(() => result.current.syncRecent({ quiet: true }))
    expect(result.current.status.error).toBe('')
    await act(() => result.current.syncRecent())
    expect(result.current.status.error).toBe('Sync is down')
  })

  it('runs one sync at a time: a quiet one is skipped and a requested one waits', async () => {
    const { result, sent } = renderSync()

    await act(async () => {
      const first = result.current.loadHealth(range)
      const quiet = result.current.syncRecent({ quiet: true })
      const second = result.current.loadHealth({ end: '2026-12-15' })
      expect(sent(SYNC)).toHaveLength(1)
      await Promise.all([first, quiet, second])
    })

    expect(sent(SYNC)).toEqual([range, { end: '2026-12-15' }])
  })

  it('does not sync again when one has just run', async () => {
    const { result, sent } = renderSync()
    await act(async () => result.current.syncIfDue())
    await act(async () => result.current.syncIfDue())
    expect(sent(SYNC)).toHaveLength(1)
  })

  it('merges records by type and day', async () => {
    const { result } = renderSync()
    await act(() => result.current.loadHealth())
    const newer = { ...steps, value: { countSum: '4000' } }
    const sleep = { ...steps, type: 'sleep' }
    act(() => result.current.mergeRecords([newer, sleep]))
    expect(result.current.records).toEqual([newer, sleep])
  })
})
