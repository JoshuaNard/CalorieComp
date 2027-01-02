import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/api'
import { useAccount } from './useAccount'

const routes = {
  'GET /auth/me/': { username: 'jordan' },
  'GET /providers/google-health/status/': { connected: true },
  'GET /providers/oura/': { available: true, connected: false },
  'POST /auth/logout/': {},
}

function renderAccount(overrides: Record<string, unknown> = {}) {
  const api = mockApi({ ...routes, ...overrides })

  const options = {
    token: 'token',
    onSignOut: vi.fn(),
    setError: vi.fn(),
    setProviders: vi.fn(),
    loadFriends: vi.fn(async () => {}),
    loadHealth: vi.fn(async () => {}),
  }

  const { result } = renderHook(() => useAccount(options))
  return { ...api, ...options, result }
}

describe('useAccount', () => {
  afterEach(() => window.history.replaceState({}, '', '/'))

  it('loads the account, its providers and stored health data', async () => {
    const { result, setProviders, loadFriends, loadHealth } = renderAccount()
    await waitFor(() => expect(result.current.account?.username).toBe('jordan'))
    expect(setProviders).toHaveBeenCalledWith({ googleLinked: true, oura: routes['GET /providers/oura/'], mockData: false })
    expect(loadFriends).toHaveBeenCalledOnce()
    expect(loadHealth).toHaveBeenCalledOnce()
    expect(loadHealth).toHaveBeenCalledWith(undefined)
  })

  it('starts the 30-day import in the same step as it reports a new link', async () => {
    window.history.replaceState({}, '', '/?google_health=connected')
    const order: string[] = []
    const { setProviders, loadHealth } = renderAccount()

    setProviders.mockImplementation(() => {
      order.push('providers')
      queueMicrotask(() => order.push('next step'))
    })

    loadHealth.mockImplementation(async () => {
      order.push('import')
    })

    await waitFor(() => expect(order).toEqual(['providers', 'import', 'next step']))
    expect(loadHealth).toHaveBeenCalledWith({ start: expect.any(String), end: expect.any(String) })
    expect(window.location.search).toBe('')
  })

  it('shows why linking failed and clears the address', () => {
    window.history.replaceState({}, '', '/?oura=denied')
    const { setError } = renderAccount()
    expect(setError).toHaveBeenCalledWith(expect.stringContaining('Oura authorization was cancelled'))
    expect(window.location.search).toBe('')
  })

  it('loads no health data when nothing is linked', async () => {
    const { result, loadHealth } = renderAccount({ 'GET /providers/google-health/status/': { connected: false } })
    await waitFor(() => expect(result.current.account).not.toBeNull())
    expect(loadHealth).not.toHaveBeenCalled()
  })

  it('signs out only when the sign-in is rejected', async () => {
    const { result, onSignOut } = renderAccount({ 'GET /auth/me/': new Response('{}', { status: 401 }) })
    await waitFor(() => expect(onSignOut).toHaveBeenCalledOnce())
    expect(result.current.loadFailed).toBe(false)
  })

  it('offers a retry after any other failure', async () => {
    const overrides: Record<string, unknown> = { 'GET /auth/me/': new Error('Server hiccup') }
    const { result, onSignOut } = renderAccount(overrides)
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
    expect(onSignOut).not.toHaveBeenCalled()
    mockApi(routes)
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.account?.username).toBe('jordan'))
    expect(result.current.loadFailed).toBe(false)
  })

  it('signs out of this device even if the server fails', async () => {
    const { result, sent, onSignOut } = renderAccount({ 'POST /auth/logout/': new Error('Down') })
    await act(() => result.current.signOut())
    expect(sent('/auth/logout/')).toHaveLength(1)
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
