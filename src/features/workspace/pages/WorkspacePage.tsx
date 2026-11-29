import { useCallback, useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { apiRequest } from '../../../shared/api/client'
import StatusMessage from '../../../shared/components/StatusMessage'
import FriendsPanel from '../components/FriendsPanel'
import GoogleHealthCard from '../components/GoogleHealthCard'
import HealthRecords from '../components/HealthRecords'
import WorkspaceHeader from '../components/WorkspaceHeader'
import type { Account, FriendRequest, FriendSummary, HealthRecord } from '../types'
import './WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }
type Requests = { incoming: FriendRequest[]; outgoing: FriendRequest[] }

function WorkspacePage({ token, onSignOut }: Props) {
  const [account, setAccount] = useState<Account | null>(null)
  const [connected, setConnected] = useState(false)
  const [friends, setFriends] = useState<FriendSummary[]>([])
  const [requests, setRequests] = useState<Requests>({ incoming: [], outgoing: [] })
  const [records, setRecords] = useState<HealthRecord[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refreshFriends = useCallback(async () => {
    const [friendList, friendRequests] = await Promise.all([
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ])
    setFriends(friendList.friends)
    setRequests(friendRequests)
  }, [token])

  useEffect(() => {
    const callbackStatus = new URLSearchParams(window.location.search).get('google_health')
    if (callbackStatus === 'connected') setMessage('Google Health is connected. Sync your latest data when you are ready.')
    if (callbackStatus) window.history.replaceState({}, '', window.location.pathname)
    Promise.all([
      apiRequest<Account>('/auth/me/', token),
      apiRequest<{ connected: boolean }>('/providers/google-health/status/', token),
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ]).then(([me, status, friendList, friendRequests]) => {
      setAccount(me)
      setConnected(status.connected)
      setFriends(friendList.friends)
      setRequests(friendRequests)
    }).catch(() => onSignOut())
  }, [token, onSignOut])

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

  async function syncHealth() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const end = new Date()
      const start = new Date()
      start.setDate(end.getDate() - 6)
      const toDate = (value: Date) => value.toISOString().slice(0, 10)
      await apiRequest('/providers/google-health/sync/', token, {
        method: 'POST', body: JSON.stringify({ start: toDate(start), end: toDate(end) }),
      })
      const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${toDate(start)}&end=${toDate(end)}`, token)
      setRecords(result.results)
      setMessage(`Loaded ${result.results.length} daily health records.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sync health data.')
    } finally {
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
      <div className="welcome-copy"><div className="workspace-kicker">YOUR SPACE</div><h1>Better, together.</h1><p>Connect your Google Health account, then invite friends to join you.</p></div>
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      <GoogleHealthCard connected={connected} busy={busy} onConnect={connectGoogleHealth} onSync={syncHealth}/>
      {connected && <HealthRecords records={records}/>}
      <FriendsPanel friends={friends} incoming={requests.incoming} outgoing={requests.outgoing} busy={busy} onAdd={sendFriendRequest} onRespond={respondToRequest}/>
      <p className="privacy-note"><Heart size={13}/> Your health records are private by default. Friend connections do not share health data.</p>
    </div>
  </main>
}

export default WorkspacePage
