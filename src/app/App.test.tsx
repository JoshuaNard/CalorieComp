import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { App } from '@/app/App'

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('App', () => {
  it('starts at account creation when no session token exists', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
  })

  const workspaceApi = (fail?: () => Response | Promise<Response>) => vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/auth/me/')) return fail ? fail() : response({ username: 'jordan', email: '' })
    if (path.endsWith('/providers/google-health/status/')) return response({ connected: false })
    if (path.endsWith('/competition/')) return response({
      friends: [], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35,
      share_progress: false, share_extended_progress: false, start: '2026-12-13', end: '2026-12-19', participants: [],
    })
    if (path.endsWith('/friends/')) return response({ friends: [] })
    return response({ incoming: [], outgoing: [] })
  })

  it('keeps a saved sign-in across app restarts and clears it on sign out', async () => {
    localStorage.setItem('caloriecomp-token', 'saved-token')
    vi.stubGlobal('fetch', workspaceApi())
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /sign out/i }))
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    expect(localStorage.getItem('caloriecomp-token')).toBeNull()
  })

  it('moves a sign-in from the old session storage so people stay signed in', async () => {
    sessionStorage.setItem('caloriecomp-token', 'session-token')
    vi.stubGlobal('fetch', workspaceApi())
    render(<App />)
    expect(await screen.findByRole('button', { name: /sign out/i })).toBeInTheDocument()
    expect(localStorage.getItem('caloriecomp-token')).toBe('session-token')
    expect(sessionStorage.getItem('caloriecomp-token')).toBeNull()
  })

  it('signs out when the server rejects the saved sign-in', async () => {
    localStorage.setItem('caloriecomp-token', 'revoked-token')
    vi.stubGlobal('fetch', workspaceApi(() => new Response(JSON.stringify({ detail: 'Invalid token.' }), { status: 401 })))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    expect(localStorage.getItem('caloriecomp-token')).toBeNull()
  })

  it('keeps the sign-in and offers a retry when the server can\'t be reached', async () => {
    localStorage.setItem('caloriecomp-token', 'saved-token')
    let offline = true
    vi.stubGlobal('fetch', workspaceApi(() => {
      if (offline) throw new TypeError('Failed to fetch')
      return response({ username: 'jordan', email: '' })
    }))
    render(<App />)
    expect(await screen.findByText(/Couldn't reach CalorieComp/)).toBeInTheDocument()
    expect(localStorage.getItem('caloriecomp-token')).toBe('saved-token')
    offline = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: /sign out/i })).toBeInTheDocument()
  })
})
