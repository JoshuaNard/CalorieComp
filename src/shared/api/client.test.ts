import { describe, expect, it, vi } from 'vitest'
import { apiRequest } from '@/shared/api/client'

describe('apiRequest', () => {
  it('sends the API token and returns JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(apiRequest('/auth/me/', 'user-token')).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me/', expect.objectContaining({
      headers: expect.any(Headers),
    }))
    const headers = fetchMock.mock.calls[0][1].headers as Headers
    expect(headers.get('Authorization')).toBe('Token user-token')
  })

  it('throws the readable API error payload', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"Not allowed"}', { status: 403 })))
    await expect(apiRequest('/private/')).rejects.toThrow('Not allowed')
  })

  it('handles an empty successful response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    await expect(apiRequest('/auth/logout/', undefined, { method: 'POST' })).resolves.toBeUndefined()
  })
})
