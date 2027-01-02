import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FriendsSocial } from './FriendsSocial'

const workout = { id: '1-0', username: 'maya', date: '2026-12-19', type: 'RUNNING', minutes: 30, calories: 240, distance: 5 }
const feed = { share_activity: false, friends: [{ username: 'maya', sharing: true }], workouts: [workout] }
const totals = { calories: 2000, workouts: 120, sleep: 42, steps: 40000, distance: 22 }

const overview = {
  username: 'maya', start: '2026-12-13', end: '2026-12-19',
  goals: { calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, step_goal: 70000, distance_goal: 35 },
  totals, days: [{ date: '2026-12-19', calories: 240, workouts: 30, sleep: 8, steps: 6000, distance: 5 }],
  workouts: [workout],
}

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200 })
}

afterEach(() => { vi.restoreAllMocks() })

describe('FriendsSocial', () => {
  it('shows a photo post with its workout type and synced results together', async () => {
    const checkin = {
      id: 7, username: 'maya', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z',
      posted_at: '2026-12-19T12:05:00Z', type: 'RUNNING', linked_workout: true,
      results: { minutes: 30, calories: 240, distance: 5 },
    }

    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:photo'), revokeObjectURL: vi.fn() }))
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/photo/')) return new Response(new Blob(['photo'], { type: 'image/jpeg' }), { status: 200 })
      return response({ ...feed, workouts: [], check_ins: [checkin] })
    }))
    render(<FriendsSocial
      token="token"
      friends={[{ username: 'maya' }]}
      incoming={[]}
      outgoing={[]}
      onAdd={vi.fn().mockResolvedValue(undefined)}
      onRespond={vi.fn().mockResolvedValue(undefined)}/>)
    expect(await screen.findByRole('heading', { name: 'Running' })).toBeInTheDocument()
    expect(screen.getByText('Duration')).toBeInTheDocument()
    expect(screen.getByText('240')).toBeInTheDocument()
    expect(await screen.findByAltText("maya's workout")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show selfie full size' }))
    expect(screen.getByAltText("maya's selfie")).toBeInTheDocument()
  })

  it('shows shared workouts, persists sharing and opens the friend overview', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      if (String(input).endsWith('/maya/')) return response(overview)
      return response(options?.method === 'PATCH' ? { ...feed, share_activity: true } : feed)
    })

    vi.stubGlobal('fetch', fetchMock)
    render(<FriendsSocial
      token="token"
      friends={[{ username: 'maya' }]}
      incoming={[]}
      outgoing={[]}
      onAdd={vi.fn().mockResolvedValue(undefined)}
      onRespond={vi.fn().mockResolvedValue(undefined)}/>)
    expect(await screen.findByRole('heading', { name: 'Running' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Share my overview and workouts' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/friends/activity/', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ share_activity: true }),
    })))
    fireEvent.click(screen.getByRole('button', { name: /maya sharing activity/i }))
    expect(await screen.findByRole('region', { name: "maya's overview" })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Weekly progress' })).toBeInTheDocument()
    expect(screen.getByText('Goal 150')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Daily activity' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Weekly progress' }).querySelector('.competition-rings-score')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to activity' }))
    fireEvent.click(screen.getByText('Manage friends', { exact: true }))
    expect(screen.getByRole('textbox', { name: 'Friend username' })).toBeInTheDocument()
  }, 10000)
})
