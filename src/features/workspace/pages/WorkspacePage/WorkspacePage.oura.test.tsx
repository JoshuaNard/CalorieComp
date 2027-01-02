import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspacePage } from '@/features/workspace/pages/WorkspacePage/WorkspacePage'

function response(data: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

async function openProfile() {
  fireEvent.click(await screen.findByRole('button', { name: 'Profile' }))
  return within(await screen.findByRole('region', { name: 'Your profile' }))
}

function workspace({ google, oura, mock = false }: { google: boolean; oura: object; mock?: boolean }) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const path = String(input)
    if (path.endsWith('/health-dashboard/')) return response({ widgets: [], sections: ['health'], catalog: [] })
    if (path.endsWith('/check-ins/')) return response({ pending: [] })
    if (path.endsWith('/auth/me/')) return response({ username: 'jordan', email: '' })
    if (path.endsWith('/providers/google-health/status/')) return response({ connected: google, mock_data: mock })
    if (path.endsWith('/providers/google-health/sync/')) return response({ synced_records: 1 })
    if (path.endsWith('/providers/oura/connect/')) return response({ error: 'Oura is unavailable' }, 503)
    if (path.endsWith('/providers/oura/')) return options?.method === 'DELETE' ? response(null, 204) : response(oura)
    if (path.includes('/health-data/?')) return response({ results: [] })
    if (path.endsWith('/friends/')) return response({ friends: [] })
    return response({ incoming: [], outgoing: [] })
  })

  vi.stubGlobal('fetch', fetchMock)
  render(<WorkspacePage token="user-token" onSignOut={vi.fn()}/>)
  const paths = () => fetchMock.mock.calls.map(([path]) => String(path))
  return { fetchMock, paths }
}

describe('WorkspacePage with Oura', () => {
  afterEach(() => window.history.replaceState({}, '', '/'))

  it('offers Oura to someone with no health account', async () => {
    const { fetchMock } = workspace({ google: false, oura: { available: true, connected: false } })
    expect(await screen.findByRole('heading', { name: 'Connect your health data' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Link Google Health' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect Oura' }))
    expect(await screen.findByText('Oura is unavailable')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/providers/oura/connect/', expect.objectContaining({ method: 'POST' }))
  })

  it('imports 30 days after connecting Oura, and offers to sync', async () => {
    window.history.replaceState({}, '', '/?oura=connected')
    const { fetchMock } = workspace({ google: false, oura: { available: true, connected: true, needs_reconnect: false } })
    expect(await screen.findByText('Synced 1 daily health records.')).toBeInTheDocument()
    expect(window.location.search).toBe('')
    const sync = fetchMock.mock.calls.find(([path]) => String(path).endsWith('/sync/'))!
    const { start, end } = JSON.parse(String(sync[1]?.body))
    expect((Date.parse(end) - Date.parse(start)) / 86400000).toBe(29)
    expect(screen.getByRole('button', { name: 'Sync today' })).toBeInTheDocument()
    const profile = await openProfile()
    expect(profile.getByRole('button', { name: 'Sync now' })).toBeInTheDocument()
    expect(profile.queryByRole('heading', { name: 'Google Health' })).not.toBeInTheDocument()
  }, 10000)

  it('offers both sources in the profile of a demo account, and shows a failure there', async () => {
    workspace({ google: false, mock: true, oura: { available: true, connected: false } })
    const profile = await openProfile()
    expect(profile.getByRole('button', { name: 'Connect Google account' })).toBeInTheDocument()
    fireEvent.click(profile.getByRole('button', { name: 'Connect Oura' }))
    expect(await profile.findByText('Oura is unavailable')).toBeInTheDocument()
  }, 10000)

  it('shows stored records without syncing while Oura needs reconnecting', async () => {
    const { paths } = workspace({ google: true, oura: { available: true, connected: true, needs_reconnect: true } })
    expect(await screen.findByText('Oura stopped syncing. Reconnect it in your profile.')).toBeInTheDocument()
    expect((await openProfile()).getByRole('button', { name: 'Reconnect' })).toBeInTheDocument()
    await waitFor(() => expect(paths().some(path => path.includes('/health-data/?'))).toBe(true))
    expect(paths()).not.toContain('/api/providers/google-health/sync/')
  }, 10000)

  it('goes back to Google Health after Oura is disconnected', async () => {
    workspace({ google: true, oura: { available: true, connected: true, needs_reconnect: false } })
    const profile = await openProfile()
    // By text, because finding roles with two dialogs open is slow enough to time out in CI.
    fireEvent.click(profile.getByText('Disconnect'))
    await screen.findByText('Disconnect Oura?')
    expect(profile.queryByText('Google Health')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByText('Disconnect').at(-1)!)
    expect(await profile.findByText('Google Health')).toBeInTheDocument()
  }, 10000)

  it('keeps a failed Oura link visible for someone already using Google Health', async () => {
    window.history.replaceState({}, '', '/?oura=denied')
    const { paths } = workspace({ google: true, oura: { available: true, connected: false } })
    expect(await screen.findByRole('heading', { name: 'Health overview' })).toBeInTheDocument()
    await waitFor(() => expect(paths().some(path => path.includes('/health-data/?'))).toBe(true))
    expect(screen.getByText('Oura authorization was cancelled. You can try again.')).toBeInTheDocument()
  })
})
