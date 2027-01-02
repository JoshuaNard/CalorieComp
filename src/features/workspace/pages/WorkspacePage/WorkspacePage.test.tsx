import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import { AUTO_SYNC_MS } from '@/features/workspace/pages/WorkspacePage/autoSync'
import { WorkspacePage } from '@/features/workspace/pages/WorkspacePage/WorkspacePage'

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const competition = {
  friends: [], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35,
  share_progress: false, share_extended_progress: false, start: '2026-12-13', end: '2026-12-19',
  participants: [{ username: 'jordan', is_you: true, sharing: true, share_extended_progress: true, steps: 35000,
    calories: 2000, workouts: 90, sleep: 40, distance: 25 }],
}

describe('WorkspacePage', () => {
  it('loads the current account, provider state, and accepted friends', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
      if (path.endsWith('/check-ins/')) return response({ pending: [] })
      if (path.endsWith('/competition/')) return response(competition)
      if (path.endsWith('/friends/activity/')) return response({ share_activity: false, friends: [], workouts: [], check_ins: [] })
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: true })

      if (path.includes('/health-data/?')) {
        return response({ results: [{ date: localHealthDate(new Date()), type: 'steps', value: { countSum: '3000' } }] })
      }

      if (path.endsWith('/friends/')) return response({ friends: [{ username: 'maya' }] })
      return response({ incoming: [], outgoing: [] })
    })

    vi.stubGlobal('fetch', fetchMock)
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    expect(await screen.findByRole('button', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.queryByText('maya')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sync today/i })).toBeInTheDocument()
    expect(await screen.findByText('3,000')).toBeInTheDocument()
    // The overview is personal health only; competition content lives on its own tab.
    expect(screen.getByRole('heading', { name: 'Health overview' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Leaderboard' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/competition/', expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Competition' }))
    expect(await screen.findByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your goals' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Daily pace' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Workout feed' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Health overview' })).not.toBeInTheDocument()
    const leaderboard = within(screen.getByRole('group', { name: 'Leaderboard metric' }))
    fireEvent.click(leaderboard.getByRole('button', { name: /^Steps$/ }))
    expect(leaderboard.getByRole('button', { name: /^Steps$/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(screen.getByRole('heading', { name: 'Health overview' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('Trends', { exact: true }))
    expect(screen.getByRole('button', { name: /sync last 7 days/i })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Steps trend' })).toBeInTheDocument()
    // Only the automatic sync on opening runs, catching up from the last sync; switching tabs doesn't sync.
    const syncs = fetchMock.mock.calls.filter(([path]) => String(path) === '/api/providers/google-health/sync/')
    expect(syncs).toHaveLength(1)
    expect(JSON.parse(String((syncs[0] as unknown as [string, RequestInit])[1].body))).toEqual({ end: localHealthDate(new Date()) })
  }, 10000)

  it('opens friends in their own tab, and workouts from the middle button', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/friends/activity/')) return response({ share_activity: false, friends: [{ username: 'maya', sharing: false }], workouts: [] })
      if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
      if (path.endsWith('/check-ins/')) return response({ pending: [] })
      if (path.endsWith('/competition/')) return response(competition)
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: false, mock_data: true })
      if (path.includes('/health-data/?')) return response({ results: [] })
      if (path.endsWith('/friends/')) return response({ friends: [{ username: 'maya' }] })
      return response({ incoming: [], outgoing: [] })
    }))
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    const button = await screen.findByRole('button', { name: 'Friends' })
    expect(screen.queryByText('maya')).not.toBeInTheDocument()
    fireEvent.click(button)
    expect(await screen.findByRole('heading', { name: 'Friends', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('maya')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Health overview' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }))
    expect(await screen.findByRole('dialog', { name: 'Workout camera' })).toBeInTheDocument()
  }, 10000)

  it('imports recent records automatically after Google Health connects', async () => {
    window.history.replaceState({}, '', '/?google_health=connected')
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      calls.push(path)
      if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
      if (path.endsWith('/check-ins/')) return response({ pending: [] })
      if (path.endsWith('/competition/')) return response(competition)
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: true })
      if (path.endsWith('/providers/google-health/sync/')) return response({ synced_records: 1 })

      if (path.includes('/health-data/?')) {
        return response({ results: [{ date: localHealthDate(new Date()), type: 'steps', value: { countSum: '3000' } }] })
      }

      if (path.endsWith('/friends/')) return response({ friends: [] })
      return response({ incoming: [], outgoing: [] })
    }))

    try {
      render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
      expect(await screen.findByText('3,000')).toBeInTheDocument()
      const syncIndex = calls.indexOf('/api/providers/google-health/sync/')
      expect(syncIndex).toBeGreaterThanOrEqual(0)
      expect(calls.findIndex(path => path.includes('/api/health-data/?'))).toBeGreaterThan(syncIndex)
      expect(calls).not.toContain('/api/competition/')
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('requires a Google Health connection before entering the workspace', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: false })
      if (path.endsWith('/friends/')) return response({ friends: [] })
      return response({ incoming: [], outgoing: [] })
    })

    vi.stubGlobal('fetch', fetchMock)
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    expect(await screen.findByRole('heading', { name: 'Connect Google Health' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Link Google Health' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Leaderboard' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/competition/', expect.anything())
  })

  it('requires Google sign-in users to choose a username before entering the workspace', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const path = String(input)
      if (path.endsWith('/auth/me/')) return response(options?.method === 'PATCH'
        ? { username: 'jordan', email: 'j@example.com', needs_username: false }
        : { username: 'google-123456abcdef', email: 'j@example.com', needs_username: true })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: true })
      if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
      if (path.endsWith('/check-ins/')) return response({ pending: [] })
      if (path.endsWith('/competition/')) return response(competition)
      if (path.includes('/health-data/?')) return response({ results: [] })
      if (path.endsWith('/friends/')) return response({ friends: [] })
      return response({ incoming: [], outgoing: [] })
    })

    vi.stubGlobal('fetch', fetchMock)
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    expect(await screen.findByRole('heading', { name: 'Complete your account' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Leaderboard' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'jordan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Complete setup' }))
    expect(await screen.findByRole('heading', { name: 'Health overview' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me/', expect.objectContaining({ method: 'PATCH' }))
  }, 10000)

  it('returns to sign-in when the saved token is no longer valid', async () => {
    const onSignOut = vi.fn()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    render(<WorkspacePage token="expired-token" onSignOut={onSignOut}/>)
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce())
  })
})

describe('automatic sync', () => {
  function connectedWorkspace() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
      if (path.endsWith('/check-ins/')) return response({ pending: [] })
      if (path.endsWith('/providers/google-health/sync/')) return response({ synced_records: 2 })
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: true })
      if (path.includes('/health-data/?')) return response({ results: [] })
      if (path.endsWith('/friends/')) return response({ friends: [] })
      return response({ incoming: [], outgoing: [] })
    })

    vi.stubGlobal('fetch', fetchMock)
    const syncs = () => fetchMock.mock.calls.filter(([path]) => String(path) === '/api/providers/google-health/sync/').length
    return syncs
  }

  function setVisibility(state: DocumentVisibilityState) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
    document.dispatchEvent(new Event('visibilitychange'))
  }

  afterEach(() => {
    vi.useRealTimers()
    setVisibility('visible')
  })

  it('syncs quietly on opening, then again every few minutes while on screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const syncs = connectedWorkspace()
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    await waitFor(() => expect(syncs()).toBe(1))
    expect(screen.queryByText(/Synced .* records/)).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_SYNC_MS - 60_000) })
    expect(syncs()).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(90_000) })
    expect(syncs()).toBe(2)
  })

  it('waits while the app is in the background and syncs on coming back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const syncs = connectedWorkspace()
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    await waitFor(() => expect(syncs()).toBe(1))
    setVisibility('hidden')
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_SYNC_MS * 2) })
    expect(syncs()).toBe(1)
    await act(async () => { setVisibility('visible') })
    await waitFor(() => expect(syncs()).toBe(2))
  })

  it('syncs and shows the new day when the app stays open past midnight', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 2, 10, 23, 58))
    const syncs = connectedWorkspace()
    render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
    await waitFor(() => expect(syncs()).toBe(1))
    const calls = () => vi.mocked(fetch).mock.calls as unknown as [string, RequestInit][]
    const accountLoads = () => calls().filter(([path]) => path === '/api/auth/me/').length
    const loadsBefore = accountLoads()
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_SYNC_MS + 60_000) })
    await waitFor(() => expect(syncs()).toBe(2))
    const ends = calls().filter(([path]) => path === '/api/providers/google-health/sync/').map(([, init]) => JSON.parse(String(init.body)).end)
    expect(ends).toEqual(['2026-03-10', '2026-03-11'])
    await waitFor(() => expect(calls().some(([path]) => path.includes('/health-data/?') && path.endsWith('end=2026-03-11'))).toBe(true))
    expect(screen.getByRole('button', { name: /sync today/i })).toBeInTheDocument()
    expect(accountLoads()).toBe(loadsBefore)
  })
})
