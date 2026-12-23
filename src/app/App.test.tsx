import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '@/app/App'

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('App', () => {
  it('starts at account creation when no session token exists', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
  })

  it('opens the workspace for a saved account and clears the session on sign out', async () => {
    sessionStorage.setItem('caloriecomp-token', 'session-token')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
      if (path.endsWith('/providers/google-health/status/')) return response({ connected: false })
      if (path.endsWith('/competition/')) return response({
        friends: [], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35,
        share_progress: false, share_extended_progress: false, start: '2026-12-13', end: '2026-12-19', participants: [],
      })
      if (path.endsWith('/friends/')) return response({ friends: [] })
      return response({ incoming: [], outgoing: [] })
    }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /sign out/i }))
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    expect(sessionStorage.getItem('caloriecomp-token')).toBeNull()
  })
})
