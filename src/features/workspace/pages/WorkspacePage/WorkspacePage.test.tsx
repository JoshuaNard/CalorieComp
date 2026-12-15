import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { localHealthDate } from '@/features/workspace/components/DailyHealth/DailyHealth'
import WorkspacePage from '@/features/workspace/pages/WorkspacePage/WorkspacePage'

function response(data: unknown) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('WorkspacePage', () => {
  it('loads the current account, provider state, and accepted friends', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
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
    expect(await screen.findByText('jordan')).toBeInTheDocument()
    expect(screen.getByText('maya')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sync today/i })).toBeInTheDocument()
    expect(await screen.findByText('3,000')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Trends', { exact: true }))
    expect(screen.getByRole('button', { name: /sync last 7 days/i })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Steps trend' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/providers/google-health/sync/', expect.anything())
  })

  it('imports recent records automatically after Google Health connects', async () => {
    window.history.replaceState({}, '', '/?google_health=connected')
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      calls.push(path)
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
      expect(calls.slice(-2)).toEqual([
        '/api/providers/google-health/sync/',
        expect.stringContaining('/api/health-data/?'),
      ])
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('returns to sign-in when the saved token is no longer valid', async () => {
    const onSignOut = vi.fn()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    render(<WorkspacePage token="expired-token" onSignOut={onSignOut}/>)
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce())
  })
})
