import { Tabs } from 'antd'
import { useCallback, useState } from 'react'
import { CompetitionPanel } from '@/features/workspace/components/CompetitionPanel/CompetitionPanel'
import { MetricDashboard } from '@/features/workspace/components/MetricDashboard/MetricDashboard'
import { ProfileModal } from '@/features/workspace/components/ProfileModal/ProfileModal'
import { WorkoutSession } from '@/features/workspace/components/WorkoutSession/WorkoutSession'
import { WorkspaceHeader } from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import { PullToRefresh } from '@/shared/components/PullToRefresh/PullToRefresh'
import { ConnectHealth } from './components/ConnectHealth'
import { FriendsDialog } from './components/FriendsDialog'
import { HealthOverview } from './components/HealthOverview'
import { HealthSources } from './components/HealthSources'
import { LoadFailed } from './components/LoadFailed'
import { StatusMessages } from './components/StatusMessages'
import { useAccount } from './hooks/useAccount'
import { useAutoSync } from './hooks/useAutoSync'
import { useFriends } from './hooks/useFriends'
import { useHealthSync } from './hooks/useHealthSync'
import { useHealthView } from './hooks/useHealthView'
import { useProviders } from './hooks/useProviders'
import { useStatus } from './hooks/useStatus'
import { useToday } from './hooks/useToday'
import '@/features/workspace/health-theme.css'
import './WorkspacePage.css'

type Props = {
  token: string
  onSignOut: () => void
}

/** Workout reminder links open the competition tab, where the check-in camera lives. */
const firstSection = () => new URLSearchParams(window.location.search).has('checkin') ? 'competition' : 'overview'

export function WorkspacePage({ token, onSignOut }: Props) {
  const [section, setSection] = useState(firstSection)
  const [modal, setModal] = useState<'friends' | 'profile' | null>(null)
  const [dashboardSections, setDashboardSections] = useState(['health'])
  const [competitionRefresh, setCompetitionRefresh] = useState(0)
  const refreshCompetition = useCallback(() => setCompetitionRefresh(current => current + 1), [])
  const { today, date, setDate } = useToday()
  const healthView = useHealthView(today, date)
  const status = useStatus()
  const friends = useFriends(token, refreshCompetition)
  const { records, mergeRecords, loadHealth, syncRecent, syncIfDue } = useHealthSync(token, status, refreshCompetition)
  const providers = useProviders(token, status)
  const { oura, mockData, connected } = providers

  const { account, setAccount, loadFailed, retry, signOut } = useAccount({
    token,
    onSignOut,
    loadHealth,
    setError: status.setError,
    loadFriends: friends.loadFriends,
    setProviders: providers.setProviders,
  })

  useAutoSync(connected, syncIfDue)

  if (!account && loadFailed) return <LoadFailed onRetry={retry} onSignOut={onSignOut}/>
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
    <ConnectHealth
      name={account.first_name || account.username}
      ouraAvailable={oura.available}
      busy={status.busy}
      error={status.error}
      onConnectGoogle={providers.connectGoogleHealth}
      onConnectOura={providers.connectOura}
      onSignOut={signOut}/>
  )

  return (
    <main className="workspace-page">
      {/* Pulling fetches the days that change, so it stays quick; the Sync button covers longer ranges. */}
      <PullToRefresh
        onRefresh={() => syncRecent()}
        refreshing={status.busy}
        disabled={!connected || modal !== null}/>

      <WorkspaceHeader
        username={account.username}
        displayName={[account.first_name, account.last_name].filter(Boolean).join(' ')}
        incomingCount={friends.requests.incoming.length}
        onOpenFriends={() => {
          setModal('friends')
          void friends.refreshFriends()
        }}
        onOpenProfile={() => setModal('profile')}
        onSignOut={signOut}/>

      <FriendsDialog
        open={modal === 'friends'}
        token={token}
        username={account.username}
        friends={friends}
        onClose={() => setModal(null)}/>

      {modal === 'profile' && (
        <ProfileModal
          account={account}
          token={token}
          onClose={() => setModal(null)}
          onSave={updated => {
            setAccount(updated)
            setModal(null)
          }}
          onPasswordSet={() => setAccount(current => current && { ...current, has_password: true })}
          onThemeSaved={theme => setAccount(current => current && { ...current, theme })}
        >
          <HealthSources
            providers={providers}
            status={status}
            onSync={() => void syncRecent()}/>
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
        {modal !== 'profile' && <StatusMessages message={status.message} error={status.error}/>}
        {oura.connected && oura.needs_reconnect && <StatusMessages error="Oura stopped syncing. Reconnect it in your profile."/>}

        {section === 'competition' && (
          <CompetitionPanel
            token={token}
            username={account.username}
            friends={friends.friends}
            mockData={mockData}
            syncing={status.busy}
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
          <HealthOverview
            username={account.username}
            records={records}
            today={today}
            date={date}
            healthView={healthView}
            busy={status.busy}
            onDateChange={setDate}
            onSync={connected ? () => void loadHealth(healthView.syncRange) : undefined}/>
        )}
      </div>

      <WorkoutSession
        token={token}
        refreshVersion={competitionRefresh}
        onChange={refreshCompetition}/>
    </main>
  )
}
