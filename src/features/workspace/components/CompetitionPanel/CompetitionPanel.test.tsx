import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CompetitionPanel from './CompetitionPanel'

describe('CompetitionPanel', () => {
  it('loads the leaderboard and saves progress sharing preferences', async () => {
    const competition = {
      friends: ['maya'], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35, share_progress: false, share_extended_progress: false,
      start: '2026-12-13', end: '2026-12-19',
      participants: [
        { username: 'alex', is_you: true, sharing: true, share_extended_progress: true, steps: 35000, calories: 2000, workouts: 90, sleep: 40, distance: 25 },
        { username: 'maya', is_you: false, sharing: false, share_extended_progress: false, steps: null, calories: null, workouts: null, sleep: null, distance: null },
      ],
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      if (String(input).endsWith('/check-ins/')) return new Response(JSON.stringify({ pending: [] }), { status: 200 })
      const result = options?.method === 'PUT' ? { ...competition, share_progress: true } : competition
      return new Response(JSON.stringify(result), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<CompetitionPanel token="token" friends={[{ username: 'maya' }]}/>)
    expect(await screen.findByRole('heading', { name: 'Weekly progress' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Your weekly progress' }).querySelector('.competition-rings-score')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Steps$/ }))
    expect(screen.getByText('35,000 steps')).toBeInTheDocument()
    expect(screen.getByText('Sharing is off')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Goals & friends' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /share my seven-day step total/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Save competition' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/competition/', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ friends: ['maya'], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35, share_progress: true, share_extended_progress: false }),
    })))
  })
})
