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
import OuraCard from '@/features/workspace/components/OuraCard/OuraCard'
import type { OuraStatus } from '@/features/workspace/components/OuraCard/OuraCard'
import { HEALTH_HISTORY_DAYS, healthPeriodRange, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthDateRange, HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import HealthRecords from '@/features/workspace/components/HealthRecords/HealthRecords'
import WorkoutSession from '@/features/workspace/components/WorkoutSession/WorkoutSession'
import WorkspaceHeader from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import { useTheme } from '@/shared/theme/ThemeProvider/ThemeProvider'
import type { Account, FriendRequest, FriendSummary, HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/health-theme.css'
import '@/features/workspace/pages/WorkspacePage/WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }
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
  // For display. Syncs read the date when they run, so they never use an old one.
  const [today, setToday] = useState(() => localHealthDate(new Date()))
  const [date, setDate] = useState(today)
  const [view, setView] = useState<'Day' | 'Trends'>('Day')
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
  const [account, setAccount] = useState<Account | null>(null)
  const { setPreference: setThemePreference } = useTheme()
  const [googleLinked, setGoogleLinked] = useState(false)
  const [oura, setOura] = useState<OuraStatus>({ available: false, connected: false })
  // Oura replaces Google Health while it's connected.
  // This is whether there's a source to sync from now: Oura can't sync while it needs reconnecting.
  const connected = oura.connected ? !oura.needs_reconnect : googleLinked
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
  const importOnLoad = useRef(['google_health', 'oura'].some(key => new URLSearchParams(window.location.search).get(key) === 'connected'))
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
    const end = localHealthDate(new Date())
    const start = shiftHealthDate(end, 1 - HEALTH_HISTORY_DAYS)
    const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${start}&end=${end}`, token)
    setRecords(result.results)
  }, [token])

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

  /** Loads stored records, syncing the given dates from Google Health or Oura first. With no start, the server picks up from the last sync. A quiet sync shows no spinner, message or error. */
  const loadHealth = useCallback(async (range?: Partial<HealthDateRange>, { quiet = false } = {}) => {
    const load = async () => {
      // Loading stored records keeps the result of linking an account on screen.
      if (range && !quiet) {
        setError('')
        setMessage('')
      }

      try {
        if (range) {
          const result = await apiRequest<{ synced_records: number }>('/providers/google-health/sync/', token, {
            method: 'POST', body: JSON.stringify(range),
          })

          if (!quiet) setMessage(`Synced ${result.synced_records} daily health records.`)
        }

        await loadRecords()
        if (range) setCompetitionRefresh(current => current + 1)
      } catch (caught) {
        if (!quiet) setError(caught instanceof Error ? caught.message : 'Could not sync health data.')
      }
    }

    if (range) await runSync(load, quiet)
    else await load()
  }, [loadRecords, runSync, token])

  /** Syncs the user's own data since their last sync, and always today and yesterday. Friends' data isn't synced here. */
  const syncRecent = useCallback((options?: { quiet?: boolean }) =>
    loadHealth({ end: localHealthDate(new Date()) }, options), [loadHealth])

  // Move on to the new day when the app stays open past midnight, unless an older day is being viewed.
  useEffect(() => {
    const checkDay = () => {
      const now = localHealthDate(new Date())
      if (now === today) return
      setToday(now)
      setDate(current => current === today ? now : current)
    }

    const timer = setInterval(checkDay, AUTO_SYNC_CHECK_MS)
    document.addEventListener('visibilitychange', checkDay)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkDay)
    }
  }, [today])

  // Sync on opening the app, then every few minutes while it's on screen, and on coming back to it.
  useEffect(() => {
    if (!connected) return

    const syncIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync.current >= AUTO_SYNC_MS) {
        void syncRecent({ quiet: true })
      }
    }

    syncIfDue()
    const timer = setInterval(syncIfDue, AUTO_SYNC_CHECK_MS)
    document.addEventListener('visibilitychange', syncIfDue)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', syncIfDue)
    }
  }, [connected, syncRecent])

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

    const ouraStatus = new URLSearchParams(window.location.search).get('oura')
    if (ouraStatus) window.history.replaceState({}, '', window.location.pathname)

    if (ouraStatus && ouraStatus !== 'connected') {
      const linkErrors: Record<string, string> = {
        denied: 'Oura authorization was cancelled. You can try again.',
        expired: 'Connecting Oura took too long or was started in another browser. Try again.',
      }

      setError(linkErrors[ouraStatus] ?? 'Could not connect Oura. Try again shortly.')
    }

    let active = true
    Promise.all([
      apiRequest<Account>('/auth/me/', token),
      apiRequest<{ connected: boolean; mock_data?: boolean }>('/providers/google-health/status/', token),
      apiRequest<OuraStatus>('/providers/oura/', token),
      apiRequest<{ friends: FriendSummary[] }>('/friends/', token),
      apiRequest<Requests>('/friends/requests/', token),
    ]).then(([me, status, ouraConnection, friendList, friendRequests]) => {
      if (!active) return
      setAccount(me)
      if (me.theme) setThemePreference(me.theme)
      setGoogleLinked(status.connected)
      setOura(ouraConnection)
      setMockData(status.mock_data === true)
      setFriends(friendList.friends)
      setRequests(friendRequests)

      if (status.connected || status.mock_data || ouraConnection.connected) {
        const shouldImport = (status.connected || ouraConnection.connected) && importOnLoad.current
        importOnLoad.current = false
        void loadHealth(shouldImport ? healthPeriodRange(localHealthDate(new Date()), { days: 30, page: 0 }) : undefined)
      }
    }).catch(caught => {
      if (!active) return
      // Only a rejected sign-in signs you out; no signal or a server hiccup offers a retry instead.
      if (caught instanceof ApiRequestError && caught.status === 401) onSignOut()
      else setLoadFailed(true)
    })
    return () => { active = false }
  }, [token, onSignOut, loadHealth, loadAttempt, setThemePreference])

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

  async function connectOura() {
    setBusy(true)
    setError('')

    try {
      const result = await apiRequest<{ authorization_url: string }>('/providers/oura/connect/', token, { method: 'POST' })
      window.location.assign(result.authorization_url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start Oura sign in.')
      setBusy(false)
    }
  }

  async function disconnectOura() {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await apiRequest('/providers/oura/', token, { method: 'DELETE' })
      setOura(current => ({ available: current.available, connected: false }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not disconnect Oura.')
    } finally {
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

  if (!account && loadFailed) return (
    <main className="workspace-loading" aria-label="Could not load your account">
      <p>Couldn't reach CalorieComp. Check your connection and try again.</p>

      <div className="workspace-loading-actions">
        <Button type="primary" onClick={() => { setLoadFailed(false); setLoadAttempt(attempt => attempt + 1) }}>Try again</Button>
        <Button type="text" onClick={onSignOut}>Sign out</Button>
      </div>
    </main>
  )

  if (!account) return <main className="workspace-loading" aria-label="Loading account">Loading your space…</main>

  if (account.needs_username) return (
    <ProfileModal
      account={account}
      token={token}
      setup
      onClose={signOut}
      onSave={setAccount}/>
  )

  if (!connected && !oura.connected && !mockData) return (
    <main className="auth-page">
      <Brand/>

      <Card className="auth-card">
        <h1>{oura.available ? 'Connect your health data' : 'Connect Google Health'}</h1>
        <p>Welcome, {account.first_name || account.username}. {oura.available ? 'Link Google Health if you wear a Fitbit, or Oura if you wear a ring,' : 'Link the Google account you use for your health data'} to access competitions and track your goals.</p>
        {error && <StatusMessage kind="error">{error}</StatusMessage>}

        <div className="account-setup-actions">
          <Button
            block
            type="primary"
            size="large"
            loading={busy}
            onClick={connectGoogleHealth}
          >
            Link Google Health
          </Button>

          {oura.available && (
            <Button
              block
              size="large"
              disabled={busy}
              onClick={connectOura}
            >
              Connect Oura
            </Button>
          )}

          <Button type="text" onClick={signOut}>Sign out</Button>
        </div>
      </Card>
    </main>
  )

  // Pulling to sync fetches the days that change, so it stays quick; the Sync button covers longer ranges.
  const pullToSync = () => syncRecent()
  const syncSelectedPeriod = () => loadHealth(view === 'Day' ? { start: date, end: date } : healthPeriodRange(today, period))
  const syncLabel = view === 'Day' ? (date === today ? 'Sync today' : 'Sync selected day') : period.page ? 'Sync selected dates' : `Sync last ${period.days} days`

  return (
    <main className="workspace-page">
      <PullToRefresh
        onRefresh={pullToSync}
        refreshing={busy}
        disabled={!connected || modal !== null}/>

      <WorkspaceHeader
        username={account.username}
        displayName={[account.first_name, account.last_name].filter(Boolean).join(' ')}
        incomingCount={requests.incoming.length}
        onOpenFriends={openFriends}
        onOpenProfile={() => setModal('profile')}
        onSignOut={signOut}/>

      <Modal
        title="Friends"
        className="workspace-modal friends-social-modal"
        width={850}
        open={modal === 'friends'}
        footer={null}
        onCancel={() => setModal(null)}
        destroyOnHidden
      >
        {friendMessage && <StatusMessage kind="success">{friendMessage}</StatusMessage>}
        {friendError && <StatusMessage kind="error">{friendError}</StatusMessage>}

        <FriendsSocial
          token={token}
          username={account.username}
          friends={friends}
          incoming={requests.incoming}
          outgoing={requests.outgoing}
          busy={friendBusy}
          onAdd={sendFriendRequest}
          onRespond={respondToRequest}/>
      </Modal>

      {modal === 'profile' && (
        <ProfileModal
          account={account}
          token={token}
          onClose={() => setModal(null)}
          onSave={updated => { setAccount(updated); setModal(null) }}
          onPasswordSet={() => setAccount(current => current && { ...current, has_password: true })}
          onThemeSaved={theme => setAccount(current => current && { ...current, theme })}
        >
          <section className="workspace-sources" aria-labelledby="workspace-sources-title">
            <h3 id="workspace-sources-title">Health data</h3>
            {message && <StatusMessage kind="success">{message}</StatusMessage>}
            {error && <StatusMessage kind="error">{error}</StatusMessage>}

            {!oura.connected && (
              <GoogleHealthCard
                connected={googleLinked}
                busy={busy}
                onConnect={connectGoogleHealth}
                onSync={() => void syncRecent()}
                syncLabel="Sync now"/>
            )}

            <OuraCard
              status={oura}
              busy={busy}
              googleLinked={googleLinked}
              onConnect={connectOura}
              onDisconnect={disconnectOura}
              onSync={() => void syncRecent()}
              syncLabel="Sync now"/>
          </section>
        </ProfileModal>
      )}

      <div className="workspace-content">
        <Tabs
          activeKey={section}
          onChange={setSection}
          items={[
            { key: 'overview', label: 'Overview' },
            { key: 'competition', label: 'Competition' },
          ]}/>

        <div className="workspace-overview-heading workspace-page-title">
          <h1>{section === 'overview' ? 'Overview' : 'Competition'}</h1>
        </div>

        {/* While the profile is open it shows these itself. */}
        {message && modal !== 'profile' && <StatusMessage kind="success">{message}</StatusMessage>}
        {error && modal !== 'profile' && <StatusMessage kind="error">{error}</StatusMessage>}
        {oura.connected && oura.needs_reconnect && <StatusMessage kind="error">Oura stopped syncing. Reconnect it in your profile.</StatusMessage>}

        {section === 'competition' && (
          <CompetitionPanel
            token={token}
            username={account.username}
            friends={friends}
            mockData={mockData}
            syncing={busy}
            refreshVersion={competitionRefresh}
            onWorkoutChange={() => setCompetitionRefresh(current => current + 1)}
            onSync={connected ? () => syncRecent() : undefined}/>
        )}

        {section === 'overview' && (
          <MetricDashboard
            token={token}
            records={records}
            date={date}
            today={today}
            onRecords={mergeRecords}
            onSections={setDashboardSections}
            onDateChange={setDate}/>
        )}

        {section === 'overview' && dashboardSections.includes('health') && (
          <section className="workspace-health-section" aria-labelledby="workspace-health-title">
            <div className="workspace-overview-heading">
              <h2 id="workspace-health-title">Health overview</h2>

              <div className="workspace-health-actions">
                {connected && <Button disabled={busy} onClick={syncSelectedPeriod}>{syncLabel}</Button>}

                <Segmented<'Day' | 'Trends'>
                  aria-label="Health view"
                  options={['Day', 'Trends']}
                  value={view}
                  onChange={setView} />
              </div>
            </div>

            <div className="workspace-health">
              {view === 'Day'
                ? (
                  <DailyHealth
                    key={account.username}
                    records={records}
                    date={date}
                    today={today}
                    username={account.username}
                    earliest={shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)}
                    onDateChange={setDate}/>
                )
                : (
                  <HealthRecords
                    records={records}
                    endDate={today}
                    period={period}
                    onPeriodChange={setPeriod}/>
                )}
            </div>

            <p className="privacy-note">Choose which goal totals and workout summaries you share with accepted friends in your competition and Friends settings.</p>
          </section>
        )}
      </div>

      <WorkoutSession
        token={token}
        refreshVersion={competitionRefresh}
        onChange={() => setCompetitionRefresh(current => current + 1)}/>
    </main>
  )
}

export default WorkspacePage
