import { Button, Card, Modal, Segmented, Tabs } from 'antd'
import MetricDashboard from '@/features/workspace/components/MetricDashboard/MetricDashboard'
import CompetitionPanel from '@/features/workspace/components/CompetitionPanel/CompetitionPanel'
import DailyHealth, { localHealthDate } from '@/features/workspace/components/DailyHealth/DailyHealth'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError, apiRequest } from '@/shared/api/client'
import Brand from '@/shared/components/Brand/Brand'
import '@/features/auth/pages/AuthPage/AuthPage.css'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import PullToRefresh from '@/shared/components/PullToRefresh/PullToRefresh'
import { disableWorkoutNotifications } from '@/features/workspace/components/WorkoutCheckIn/workoutNotifications'
import ProfileModal from '@/features/workspace/components/ProfileModal/ProfileModal'
import FriendsSocial from '@/features/workspace/components/FriendsSocial/FriendsSocial'
import GoogleHealthCard from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'
import { HEALTH_HISTORY_DAYS, healthPeriodRange, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthDateRange, HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import HealthRecords from '@/features/workspace/components/HealthRecords/HealthRecords'
import WorkspaceHeader from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import { useTheme } from '@/shared/theme/ThemeProvider/ThemeProvider'
import type { Account, FriendRequest, FriendSummary, HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/health-theme.css'
import '@/features/workspace/pages/WorkspacePage/WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }
type CompetitionSyncResult = {
  synced_records: number
  friends_synced: number
  friends_recent: number
  friends_failed: number
  friends_deferred: number
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export function competitionSyncMessage(result: CompetitionSyncResult) {
  const friends = result.friends_synced + result.friends_recent
  return [
    friends ? `Synced your data and ${plural(friends, 'friend')}.` : 'Synced your data.',
    result.friends_failed ? `Couldn't sync ${plural(result.friends_failed, 'friend')}.` : '',
    result.friends_deferred ? `${plural(result.friends_deferred, 'more friend')} will sync next time.` : '',
  ].filter(Boolean).join(' ')
}

type Requests = { incoming: FriendRequest[]; outgoing: FriendRequest[] }

/** While the app is open and on screen, sync about this often. */
export const AUTO_SYNC_MS = 5 * 60 * 1000
/** How often to check whether an automatic sync is due. */
const AUTO_SYNC_CHECK_MS = 30 * 1000

function WorkspacePage({ token, onSignOut }: Props) {
  // Workout reminder links open the competition tab, where the check-in camera lives.
  const [section, setSection] = useState(() => new URLSearchParams(window.location.search).has('checkin') ? 'competition' : 'overview')
  const [modal, setModal] = useState<'friends' | 'profile' | null>(null)
  const [friendBusy, setFriendBusy] = useState(false)
  const [friendMessage, setFriendMessage] = useState('')
  const [friendError, setFriendError] = useState('')
  const [today] = useState(() => localHealthDate(new Date()))
  const [date, setDate] = useState(today)
  const [view, setView] = useState<'Day' | 'Trends'>('Day')
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
  const [account, setAccount] = useState<Account | null>(null)
  const { setPreference: setThemePreference } = useTheme()
  const [connected, setConnected] = useState(false)
  const [mockData, setMockData] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [friends, setFriends] = useState<FriendSummary[]>([])
  const [requests, setRequests] = useState<Requests>({ incoming: [], outgoing: [] })
  const [dashboardSections, setDashboardSections] = useState(['health'])
  const mergeRecords = useCallback((incoming: HealthRecord[]) => setRecords(current => {
    const merged = new Map(current.map(record => [record.type + record.date, record]))
    incoming.forEach(record => merged.set(record.type + record.date, record))
    return Array.from(merged.values())
  }), [])
  const [records, setRecords] = useState<HealthRecord[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [competitionRefresh, setCompetitionRefresh] = useState(0)
  const importOnLoad = useRef(new URLSearchParams(window.location.search).get('google_health') === 'connected')
  // Shared by every kind of sync: an automatic sync skips while another runs, and one you ask for waits its turn.
  const inFlight = useRef<Promise<unknown> | null>(null)
  const lastSync = useRef(0)

  const refreshFriends = useCallback(async () => {
    const [friendList, friendRequests] = await Promise.all([
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ])
    setFriends(friendList.friends)
    setRequests(friendRequests)
  }, [token])

  const loadRecords = useCallback(async () => {
    const start = shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)
    const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${start}&end=${today}`, token)
    setRecords(result.results)
  }, [today, token])

  /** Runs one sync at a time. A quiet sync is skipped if another is running; any other waits for it first. */
  const runSync = useCallback(async (sync: () => Promise<void>, quiet: boolean) => {
    if (quiet && inFlight.current) return
    if (!quiet) setBusy(true)
    try {
      while (inFlight.current) await inFlight.current.catch(() => {})
      lastSync.current = Date.now()
      const run = sync()
      inFlight.current = run
      try { await run } finally { if (inFlight.current === run) inFlight.current = null }
    } finally {
      if (!quiet) setBusy(false)
    }
  }, [])

  const loadHealth = useCallback(async (range?: HealthDateRange) => {
    const load = async () => {
      setError('')
      setMessage('')
      try {
        if (range) {
          const result = await apiRequest<{ synced_records: number }>('/providers/google-health/sync/', token, {
            method: 'POST', body: JSON.stringify(range),
          })
          setMessage(`Synced ${result.synced_records} daily health records.`)
        }
        await loadRecords()
        if (range) setCompetitionRefresh(current => current + 1)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not sync health data.')
      }
    }
    if (range) await runSync(load, false)
    else await load()
  }, [loadRecords, runSync, token])

  /**
   * Syncs today and yesterday for the user and the competitors who share with them.
   * A quiet sync runs in the background: no spinner, message or error, and the next one retries.
   */
  const syncCompetition = useCallback(({ quiet = false } = {}) => runSync(async () => {
    if (!quiet) {
      setError('')
      setMessage('')
    }
    try {
      const result = await apiRequest<CompetitionSyncResult>('/competition/sync/', token, { method: 'POST' })
      await loadRecords()
      setCompetitionRefresh(current => current + 1)
      if (!quiet) setMessage(competitionSyncMessage(result))
    } catch (caught) {
      if (!quiet) setError(caught instanceof Error ? caught.message : 'Could not sync the competition.')
    }
  }, quiet), [loadRecords, runSync, token])

  // Sync on opening the app, then every few minutes while it's on screen, and on coming back to it.
  useEffect(() => {
    if (!connected) return
    const syncIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync.current >= AUTO_SYNC_MS) {
        void syncCompetition({ quiet: true })
      }
    }
    syncIfDue()
    const timer = setInterval(syncIfDue, AUTO_SYNC_CHECK_MS)
    document.addEventListener('visibilitychange', syncIfDue)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', syncIfDue)
    }
  }, [connected, syncCompetition])

  useEffect(() => {
    const callbackStatus = new URLSearchParams(window.location.search).get('google_health')
    if (callbackStatus) window.history.replaceState({}, '', window.location.pathname)
    if (callbackStatus && callbackStatus !== 'connected') {
      const linkErrors: Record<string, string> = {
        denied: 'Google authorization was cancelled. You can try again.',
        account_conflict: 'This Google account is already linked. Sign out and sign in with that Google account.',
        scope_denied: 'Google did not grant every required health permission. Try linking again.',
        health_profile: 'Set up Google Health with your Google account, then try linking again.',
      }
      setError(linkErrors[callbackStatus] ?? 'Could not link Google Health. Check your Google account and try again.')
    }
    let active = true
    Promise.all([
      apiRequest<Account>('/auth/me/', token),
      apiRequest<{ connected: boolean; mock_data?: boolean }>('/providers/google-health/status/', token),
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ]).then(([me, status, friendList, friendRequests]) => {
      if (!active) return
      setAccount(me)
      if (me.theme) setThemePreference(me.theme)
      setConnected(status.connected)
      setMockData(status.mock_data === true)
      setFriends(friendList.friends)
      setRequests(friendRequests)
      if (status.connected || status.mock_data) {
        const shouldImport = status.connected && importOnLoad.current
        importOnLoad.current = false
        void loadHealth(shouldImport ? healthPeriodRange(today, { days: 30, page: 0 }) : undefined)
      }
    }).catch(caught => {
      if (!active) return
      // Only a rejected sign-in signs you out; no signal or a server hiccup offers a retry instead.
      if (caught instanceof ApiRequestError && caught.status === 401) onSignOut()
      else setLoadFailed(true)
    })
    return () => { active = false }
  }, [token, onSignOut, loadHealth, today, loadAttempt, setThemePreference])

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

  async function openFriends() {
    setModal('friends')
    setFriendBusy(true)
    setFriendError('')
    setFriendMessage('')
    try {
      await refreshFriends()
    } catch (caught) {
      setFriendError(caught instanceof Error ? caught.message : 'Could not load friends.')
    } finally {
      setFriendBusy(false)
    }
  }

  async function sendFriendRequest(username: string) {
    setFriendBusy(true)
    setFriendError('')
    setFriendMessage('')
    try {
      await apiRequest('/friends/requests/', token, { method: 'POST', body: JSON.stringify({ username }) })
      await refreshFriends()
      setFriendMessage('Friend request sent.')
    } catch (caught) {
      setFriendError(caught instanceof Error ? caught.message : 'Could not send friend request.')
      throw caught
    } finally {
      setFriendBusy(false)
    }
  }

  async function respondToRequest(requestId: number, action: 'accept' | 'decline') {
    setFriendBusy(true)
    setFriendError('')
    setFriendMessage('')
    try {
      await apiRequest(`/friends/requests/${requestId}/respond/`, token, {
        method: 'POST', body: JSON.stringify({ action }),
      })
      await refreshFriends()
      if (action === 'accept') setCompetitionRefresh(current => current + 1)
      setFriendMessage(action === 'accept' ? 'Friend added.' : 'Friend request declined.')
    } catch (caught) {
      setFriendError(caught instanceof Error ? caught.message : 'Could not update friend request.')
    } finally {
      setFriendBusy(false)
    }
  }

  async function signOut() {
    try { await disableWorkoutNotifications(token) } catch { /* Sign out even if push service is unavailable. */ }
    try { await apiRequest('/auth/logout/', token, { method: 'POST' }) } catch { /* Clear the local session if the API is unavailable. */ }
    onSignOut()
  }

  if (!account && loadFailed) return <main className="workspace-loading" aria-label="Could not load your account">
    <p>Couldn't reach CalorieComp. Check your connection and try again.</p>
    <div className="workspace-loading-actions">
      <Button type="primary" onClick={() => { setLoadFailed(false); setLoadAttempt(attempt => attempt + 1) }}>Try again</Button>
      <Button type="text" onClick={onSignOut}>Sign out</Button>
    </div>
  </main>

  if (!account) return <main className="workspace-loading" aria-label="Loading account">Loading your space…</main>

  if (account.needs_username) return <ProfileModal account={account} token={token} setup
    onClose={signOut} onSave={setAccount}/>

  if (!connected && !mockData) return <main className="auth-page">
    <Brand/>
    <Card className="auth-card">
      <h1>Connect Google Health</h1>
      <p>Welcome, {account.first_name || account.username}. Link the Google account you use for your health data to access competitions and track your goals.</p>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      <div className="account-setup-actions">
        <Button block type="primary" size="large" loading={busy} onClick={connectGoogleHealth}>Link Google Health</Button>
        <Button type="text" onClick={signOut}>Sign out</Button>
      </div>
    </Card>
  </main>

  // Pulling to sync fetches the days that change, so it stays quick; the Sync button covers longer ranges.
  const pullToSync = section === 'competition' ? () => syncCompetition() : () => loadHealth({ start: shiftHealthDate(today, -1), end: today })
  const syncSelectedPeriod = () => loadHealth(view === 'Day' ? { start: date, end: date } : healthPeriodRange(today, period))
  const syncLabel = view === 'Day' ? (date === today ? 'Sync today' : 'Sync selected day') : period.page ? 'Sync selected dates' : `Sync last ${period.days} days`

  return <main className="workspace-page">
    <PullToRefresh onRefresh={pullToSync} refreshing={busy} disabled={!connected || modal !== null}/>
    <WorkspaceHeader username={account.username} displayName={[account.first_name, account.last_name].filter(Boolean).join(' ')}
      incomingCount={requests.incoming.length} onOpenFriends={openFriends} onOpenProfile={() => setModal('profile')} onSignOut={signOut}/>
    <Modal title="Friends" className="workspace-modal friends-social-modal" width={850} open={modal === 'friends'} footer={null} onCancel={() => setModal(null)} destroyOnHidden>
      {friendMessage && <StatusMessage kind="success">{friendMessage}</StatusMessage>}
      {friendError && <StatusMessage kind="error">{friendError}</StatusMessage>}
      <FriendsSocial token={token} username={account.username} friends={friends} incoming={requests.incoming} outgoing={requests.outgoing} busy={friendBusy}
        onAdd={sendFriendRequest} onRespond={respondToRequest}/>
    </Modal>
    {modal === 'profile' && <ProfileModal account={account} token={token} onClose={() => setModal(null)}
      onSave={updated => { setAccount(updated); setModal(null) }}
      onPasswordSet={() => setAccount(current => current && { ...current, has_password: true })}
      onThemeSaved={theme => setAccount(current => current && { ...current, theme })}/> }
    <div className="workspace-content">
      <Tabs activeKey={section} onChange={setSection} items={[
        { key: 'overview', label: 'Overview' },
        { key: 'competition', label: 'Competition' },
      ]}/>
      <div className="workspace-overview-heading workspace-page-title">
        <h1>{section === 'overview' ? 'Overview' : 'Competition'}</h1>
      </div>
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {section === 'competition' && <CompetitionPanel token={token} username={account.username} friends={friends} mockData={mockData} syncing={busy}
        refreshVersion={competitionRefresh}
        onSync={connected ? () => syncCompetition() : undefined}/>}
      {section === 'overview' && <MetricDashboard token={token} records={records} date={date} today={today} onRecords={mergeRecords} onSections={setDashboardSections} onDateChange={setDate}/>}
      {section === 'overview' && dashboardSections.includes('health') && <section className="workspace-health-section" aria-labelledby="workspace-health-title">
        <div className="workspace-overview-heading">
          <h2 id="workspace-health-title">Health overview</h2>
          {(connected || mockData) && <Segmented<'Day' | 'Trends'> aria-label="Health view" options={['Day', 'Trends']} value={view} onChange={setView} />}
        </div>
        <div className={`workspace-dashboard ${connected ? '' : 'workspace-dashboard-single'}`}>
          <div className="workspace-health">
            {(connected || mockData) && (view === 'Day'
              ? <DailyHealth key={account.username} records={records} date={date} today={today} username={account.username}
                earliest={shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)} onDateChange={setDate}/>
              : <HealthRecords records={records} endDate={today} period={period} onPeriodChange={setPeriod}/>)}
          </div>
          {connected && <div className="workspace-sidebar">
            <GoogleHealthCard connected busy={busy} onConnect={connectGoogleHealth} onSync={syncSelectedPeriod} syncLabel={syncLabel}/>
          </div>}
        </div>
        <p className="privacy-note">Choose which goal totals and workout summaries you share with accepted friends in your competition and Friends settings.</p>
      </section>}
    </div>
  </main>
}

export default WorkspacePage
