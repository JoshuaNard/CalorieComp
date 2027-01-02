import { useCallback, useState } from 'react'
import { apiRequest, errorMessage } from '@/shared/api/client'
import type { FriendRequest, FriendSummary } from '@/features/workspace/types'

type Requests = { incoming: FriendRequest[]; outgoing: FriendRequest[] }

export function useFriends(token: string, onFriendAdded: () => void) {
  const [friends, setFriends] = useState<FriendSummary[]>([])
  const [requests, setRequests] = useState<Requests>({ incoming: [], outgoing: [] })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const loadFriends = useCallback(async () => {
    const [friendList, friendRequests] = await Promise.all([
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ])

    setFriends(friendList.friends)
    setRequests(friendRequests)
  }, [token])

  /** Shows progress and any failure, then passes the failure on. */
  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await action()
    } catch (caught) {
      setError(errorMessage(caught, fallback))
      throw caught
    } finally {
      setBusy(false)
    }
  }

  const refreshFriends = () => run(loadFriends, 'Could not load friends.').catch(() => {})

  /** Rejects if the request fails, so the form can keep what was typed. */
  const sendRequest = (username: string) => run(async () => {
    await apiRequest('/friends/requests/', token, { method: 'POST', body: JSON.stringify({ username }) })
    await loadFriends()
    setMessage('Friend request sent.')
  }, 'Could not send friend request.')

  const respondToRequest = (requestId: number, action: 'accept' | 'decline') => run(async () => {
    await apiRequest(`/friends/requests/${requestId}/respond/`, token, { method: 'POST', body: JSON.stringify({ action }) })
    await loadFriends()
    if (action === 'accept') onFriendAdded()
    setMessage(action === 'accept' ? 'Friend added.' : 'Friend request declined.')
  }, 'Could not update friend request.').catch(() => {})

  return { friends, requests, busy, message, error, loadFriends, refreshFriends, sendRequest, respondToRequest }
}

export type Friends = ReturnType<typeof useFriends>
