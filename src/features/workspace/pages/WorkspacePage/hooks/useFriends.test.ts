import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/api'
import { useFriends } from './useFriends'

const lists = {
  'GET /friends/requests/': { incoming: [{ id: 4, username: 'ben' }], outgoing: [] },
  'GET /friends/': { friends: [{ username: 'maya' }] },
}

describe('useFriends', () => {
  it('loads friends and requests', async () => {
    mockApi(lists)
    const { result } = renderHook(() => useFriends('token', vi.fn()))
    await act(() => result.current.refreshFriends())
    expect(result.current.friends).toEqual([{ username: 'maya' }])
    expect(result.current.requests.incoming).toHaveLength(1)
    expect(result.current.busy).toBe(false)
  })

  it('shows a failure to load without rejecting', async () => {
    mockApi({ 'GET /friends/': new Error('Friends are down') })
    const { result } = renderHook(() => useFriends('token', vi.fn()))
    await act(() => result.current.refreshFriends())
    expect(result.current.error).toBe('Friends are down')
  })

  it('sends a request', async () => {
    const { sent } = mockApi({ ...lists, 'POST /friends/requests/': {} })
    const { result } = renderHook(() => useFriends('token', vi.fn()))
    await act(() => result.current.sendRequest('zoe'))
    expect(sent('/friends/requests/')).toContainEqual({ username: 'zoe' })
    expect(result.current.message).toBe('Friend request sent.')
  })

  it('rejects when a request fails, so the form keeps the name', async () => {
    mockApi({ 'POST /friends/requests/': new Error('No such person') })
    const { result } = renderHook(() => useFriends('token', vi.fn()))

    await act(async () => {
      await expect(result.current.sendRequest('zoe')).rejects.toThrow('No such person')
    })

    expect(result.current).toMatchObject({ error: 'No such person', message: '', busy: false })
  })

  it.each([['accept', 1, 'Friend added.'], ['decline', 0, 'Friend request declined.']] as const)(
    'reports the result of %s', async (action, added, message) => {
      const onFriendAdded = vi.fn()
      mockApi({ ...lists, 'POST /friends/requests/4/respond/': {} })
      const { result } = renderHook(() => useFriends('token', onFriendAdded))
      await act(() => result.current.respondToRequest(4, action))
      expect(onFriendAdded).toHaveBeenCalledTimes(added)
      expect(result.current.message).toBe(message)
    },
  )
})
