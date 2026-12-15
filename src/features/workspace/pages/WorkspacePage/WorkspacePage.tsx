import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import FriendsPanel from '@/features/workspace/components/FriendsPanel/FriendsPanel'
import GoogleHealthCard from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'
import HealthRecords from '@/features/workspace/components/HealthRecords/HealthRecords'
import WorkspaceHeader from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import type { Account, FriendRequest, FriendSummary, HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/pages/WorkspacePage/WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }
type Requests = { incoming: FriendRequest[]; outgoing: FriendRequest[] }

function WorkspacePage({ token, onSignOut }: Props) {
  const [account, setAccount] = useState<Account | null>(null)
  const [connected, setConnected] = useState(false)
  const [mockData, setMockData] = useState(false)
  const [friends, setFriends] = useState<FriendSummary[]>([])
  const [requests, setRequests] = useState<Requests>({ incoming: [], outgoing: [] })
  const [records, setRecords] = useState<HealthRecord[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const importOnLoad = useRef(new URLSearchParams(window.location.search).get('google_health') === 'connected')

  const refreshFriends = useCallback(async () => {
    const [friendList, friendRequests] = await Promise.all([
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ])
    setFriends(friendList.friends)
    setRequests(friendRequests)
  }, [token])

  const loadHealth = useCallback(async (sync: boolean) => {
    if (sync) setBusy(true)
    setError('')
    setMessage('')
    try {
      const end = new Date()
      const start = new Date()
      start.setDate(end.getDate() - 6)
      const toDate = (value: Date) => value.toISOString().slice(0, 10)
      if (sync) await apiRequest('/providers/google-health/sync/', token, {
        method: 'POST', body: JSON.stringify({ start: toDate(start), end: toDate(end) }),
      })
      const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${toDate(start)}&end=${toDate(end)}`, token)
      setRecords(result.results)
      if (sync) setMessage(`Loaded ${result.results.length} daily health records.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sync health data.')
    } finally {
      if (sync) setBusy(false)
    }
  }, [token])

  useEffect(() => {
    const callbackStatus = new URLSearchParams(window.location.search).get('google_health')
    if (callbackStatus) window.history.replaceState({}, '', window.location.pathname)
    let active = true
    Promise.all([
      apiRequest<Account>('/auth/me/', token),
      apiRequest<{ connected: boolean; mock_data?: boolean }>('/providers/google-health/status/', token),
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ]).then(([me, status, friendList, friendRequests]) => {
      if (!active) return
      setAccount(me)
      setConnected(status.connected)
      setMockData(status.mock_data === true)
      setFriends(friendList.friends)
      setRequests(friendRequests)
      if (status.connected || status.mock_data) {
        const shouldImport = status.connected && importOnLoad.current
        importOnLoad.current = false
        void loadHealth(shouldImport)
      }
    }).catch(() => {
      if (active) onSignOut()
    })
    return () => { active = false }
  }, [token, onSignOut, loadHealth])

  async function connectGoogleHealth() {
    setBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ authorization_url: string }>('/providers/google-health/connect/', token)
      window.location.assign(result.authorization_url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start Google Health sign in.')
      setBusy(false)
    }
  }

  async function sendFriendRequest(username: string) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiRequest('/friends/requests/', token, { method: 'POST', body: JSON.stringify({ username }) })
      await refreshFriends()
      setMessage('Friend request sent.')
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : 'Could not send friend request.'
      setError(reason)
      throw caught
    } finally {
      setBusy(false)
    }
  }

  async function respondToRequest(requestId: number, action: 'accept' | 'decline') {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`/friends/requests/${requestId}/respond/`, token, {
        method: 'POST', body: JSON.stringify({ action }),
      })
      await refreshFriends()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update friend request.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    try { await apiRequest('/auth/logout/', token, { method: 'POST' }) } catch { /* Clear the local session if the API is unavailable. */ }
    onSignOut()
  }

  if (!account) return <main className="workspace-loading" aria-label="Loading account">Loading your space…</main>

  return <main className="workspace-page">
    <WorkspaceHeader username={account.username} onSignOut={signOut}/>
    <div className="workspace-content">
      <h1>Overview</h1>
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {mockData
        ? <p className="privacy-note">Sample data for frontend development.</p>
        : <GoogleHealthCard connected={connected} busy={busy} onConnect={connectGoogleHealth} onSync={() => loadHealth(true)}/>}
      {(connected || mockData) && <HealthRecords records={records}/>}
      <FriendsPanel friends={friends} incoming={requests.incoming} outgoing={requests.outgoing} busy={busy} onAdd={sendFriendRequest} onRespond={respondToRequest}/>
      <p className="privacy-note">Your health records are private and aren’t shared with friends.</p>
    </div>
  </main>
}

export default WorkspacePage
