import { Button, Card, Modal, Segmented, Tabs } from 'antd'
import { MetricDashboard } from '@/features/workspace/components/MetricDashboard/MetricDashboard'
import { CompetitionPanel } from '@/features/workspace/components/CompetitionPanel/CompetitionPanel'
import { DailyHealth } from '@/features/workspace/components/DailyHealth/DailyHealth'
import { useCallback, useState } from 'react'
import { Brand } from '@/shared/components/Brand/Brand'
import '@/features/auth/pages/AuthPage/AuthPage.css'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { PullToRefresh } from '@/shared/components/PullToRefresh/PullToRefresh'
import { ProfileModal } from '@/features/workspace/components/ProfileModal/ProfileModal'
import { FriendsSocial } from '@/features/workspace/components/FriendsSocial/FriendsSocial'
import { GoogleHealthCard } from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'
import { OuraCard } from '@/features/workspace/components/OuraCard/OuraCard'
import { HEALTH_HISTORY_DAYS, healthPeriodRange, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import { HealthRecords } from '@/features/workspace/components/HealthRecords/HealthRecords'
import { WorkoutSession } from '@/features/workspace/components/WorkoutSession/WorkoutSession'
import { WorkspaceHeader } from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import { useAccount } from './hooks/useAccount'
import { useAutoSync } from './hooks/useAutoSync'
import { useFriends } from './hooks/useFriends'
import { useHealthSync } from './hooks/useHealthSync'
import { useProviders } from './hooks/useProviders'
import { useStatus } from './hooks/useStatus'
import { useToday } from './hooks/useToday'
import '@/features/workspace/health-theme.css'
import '@/features/workspace/pages/WorkspacePage/WorkspacePage.css'

type Props = { token: string; onSignOut: () => void }

export function WorkspacePage({ token, onSignOut }: Props) {
  // Workout reminder links open the competition tab, where the check-in camera lives.
  const [section, setSection] = useState(() => new URLSearchParams(window.location.search).has('checkin') ? 'competition' : 'overview')
  const [modal, setModal] = useState<'friends' | 'profile' | null>(null)
  const [view, setView] = useState<'Day' | 'Trends'>('Day')
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
  const [dashboardSections, setDashboardSections] = useState(['health'])
  const [competitionRefresh, setCompetitionRefresh] = useState(0)
  const refreshCompetition = useCallback(() => setCompetitionRefresh(current => current + 1), [])
  const { today, date, setDate } = useToday()
  const status = useStatus()
  const { busy, message, error, setError } = status
  const friends = useFriends(token, refreshCompetition)
  const { records, mergeRecords, loadHealth, syncRecent, syncIfDue } = useHealthSync(token, status, refreshCompetition)
  const providers = useProviders(token, status)
  const { googleLinked, oura, mockData, connected } = providers

  const { account, setAccount, loadFailed, retry, signOut } = useAccount({
    token, onSignOut, setError, loadHealth, loadFriends: friends.loadFriends, setProviders: providers.setProviders,
  })

  useAutoSync(connected, syncIfDue)

  const openFriends = () => {
    setModal('friends')
    void friends.refreshFriends()
  }

  if (!account && loadFailed) return (
    <main className="workspace-loading" aria-label="Could not load your account">
      <p>Couldn't reach CalorieComp. Check your connection and try again.</p>

      <div className="workspace-loading-actions">
        <Button type="primary" onClick={retry}>Try again</Button>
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
            onClick={providers.connectGoogleHealth}
          >
            Link Google Health
          </Button>

          {oura.available && (
            <Button
              block
              size="large"
              disabled={busy}
              onClick={providers.connectOura}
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
        incomingCount={friends.requests.incoming.length}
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
        {friends.message && <StatusMessage kind="success">{friends.message}</StatusMessage>}
        {friends.error && <StatusMessage kind="error">{friends.error}</StatusMessage>}

        <FriendsSocial
          token={token}
          username={account.username}
          friends={friends.friends}
          incoming={friends.requests.incoming}
          outgoing={friends.requests.outgoing}
          busy={friends.busy}
          onAdd={friends.sendRequest}
          onRespond={friends.respondToRequest}/>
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
                onConnect={providers.connectGoogleHealth}
                onSync={() => void syncRecent()}
                syncLabel="Sync now"/>
            )}

            <OuraCard
              status={oura}
              busy={busy}
              googleLinked={googleLinked}
              onConnect={providers.connectOura}
              onDisconnect={providers.disconnectOura}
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
            friends={friends.friends}
            mockData={mockData}
            syncing={busy}
            refreshVersion={competitionRefresh}
            onWorkoutChange={refreshCompetition}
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
        onChange={refreshCompetition}/>
    </main>
  )
}
