import { Segmented } from 'antd'
import DailyHealth, { localHealthDate } from '@/features/workspace/components/DailyHealth/DailyHealth'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import FriendsPanel from '@/features/workspace/components/FriendsPanel/FriendsPanel'
import GoogleHealthCard from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'
import { HEALTH_HISTORY_DAYS, healthPeriodRange, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthDateRange, HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import HealthRecords from '@/features/workspace/components/HealthRecords/HealthRecords'
import WorkspaceHeader from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import type { Account, FriendRequest, FriendSummary, HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/health-theme.css'
import '@/features/workspace/pages/WorkspacePage/WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }
type Requests = { incoming: FriendRequest[]; outgoing: FriendRequest[] }

function WorkspacePage({ token, onSignOut }: Props) {
  const [today] = useState(() => localHealthDate(new Date()))
  const [date, setDate] = useState(today)
  const [view, setView] = useState<'Day' | 'Trends'>('Day')
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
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

  const loadHealth = useCallback(async (range?: HealthDateRange) => {
    if (range) setBusy(true)
    setError('')
    setMessage('')
    try {
      if (range) {
        const result = await apiRequest<{ synced_records: number }>('/providers/google-health/sync/', token, {
          method: 'POST', body: JSON.stringify(range),
        })
        setMessage(`Synced ${result.synced_records} daily health records.`)
      }
      const start = shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)
      const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${start}&end=${today}`, token)
      setRecords(result.results)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sync health data.')
    } finally {
      if (range) setBusy(false)
    }
  }, [today, token])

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
        void loadHealth(shouldImport ? healthPeriodRange(today, { days: 30, page: 0 }) : undefined)
      }
    }).catch(() => {
      if (active) onSignOut()
    })
    return () => { active = false }
  }, [token, onSignOut, loadHealth, today])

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

  const syncSelectedPeriod = () => loadHealth(view === 'Day' ? { start: date, end: date } : healthPeriodRange(today, period))
  const syncLabel = view === 'Day' ? (date === today ? 'Sync today' : 'Sync selected day') : period.page ? 'Sync selected dates' : `Sync last ${period.days} days`

  return <main className="workspace-page">
    <WorkspaceHeader username={account.username} onSignOut={signOut}/>
    <div className="workspace-content">
      <div className="workspace-overview-heading">
        <h1>Overview</h1>
        {(connected || mockData) && <Segmented<'Day' | 'Trends'> aria-label="Health view" options={['Day', 'Trends']} value={view} onChange={setView} />}
      </div>
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {mockData && <p className="workspace-sample-data">Sample data</p>}
      <div className="workspace-dashboard">
        <div className="workspace-health">
          {!mockData && !connected && <GoogleHealthCard connected={false} busy={busy} onConnect={connectGoogleHealth} onSync={syncSelectedPeriod}/>}
          {(connected || mockData) && (view === 'Day'
            ? <DailyHealth key={account.username} records={records} date={date} today={today} username={account.username}
              earliest={shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)} onDateChange={setDate}/>
            : <HealthRecords records={records} endDate={today} period={period} onPeriodChange={setPeriod}/>)}
        </div>
        <div className="workspace-sidebar">
          {connected && <GoogleHealthCard connected busy={busy} onConnect={connectGoogleHealth} onSync={syncSelectedPeriod} syncLabel={syncLabel}/>}
          <FriendsPanel friends={friends} incoming={requests.incoming} outgoing={requests.outgoing} busy={busy} onAdd={sendFriendRequest} onRespond={respondToRequest}/>
          <p className="privacy-note">Your health records are private and aren’t shared with friends.</p>
        </div>
      </div>
    </div>
  </main>
}

export default WorkspacePage
