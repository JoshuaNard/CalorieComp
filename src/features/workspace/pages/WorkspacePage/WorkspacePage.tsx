import { useCallback, useState } from 'react'
import { CompetitionPanel } from '@/features/workspace/components/CompetitionPanel/CompetitionPanel'
import { FriendsSocial } from '@/features/workspace/components/FriendsSocial/FriendsSocial'
import { MetricDashboard } from '@/features/workspace/components/MetricDashboard/MetricDashboard'
import { Profile } from '@/features/workspace/components/Profile/Profile'
import { WorkoutAlerts } from '@/features/workspace/components/WorkoutAlerts/WorkoutAlerts'
import { WorkoutCheckIn } from '@/features/workspace/components/WorkoutCheckIn/WorkoutCheckIn'
import { WorkoutSession } from '@/features/workspace/components/WorkoutSession/WorkoutSession'
import { WorkspaceHeader } from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'
import { PullToRefresh } from '@/shared/components/PullToRefresh/PullToRefresh'
import { ConnectHealth } from './components/ConnectHealth'
import { HealthOverview } from './components/HealthOverview'
import { HealthSources } from './components/HealthSources'
import { LoadFailed } from './components/LoadFailed'
import { StatusMessages } from './components/StatusMessages'
import { TabBar } from './components/TabBar'
import { useAccount } from './hooks/useAccount'
import { useAutoSync } from './hooks/useAutoSync'
import { useFriends } from './hooks/useFriends'
import { useHealthSync } from './hooks/useHealthSync'
import { useHealthView } from './hooks/useHealthView'
import { useProviders } from './hooks/useProviders'
import { useSection } from './hooks/useSection'
import type { Section } from './hooks/useSection'
import { useStatus } from './hooks/useStatus'
import { useToday } from './hooks/useToday'
import { useWorkoutButton } from './hooks/useWorkoutButton'
import '@/features/workspace/health-theme.css'
import './WorkspacePage.css'

type Props = {
  token: string
  onSignOut: () => void
}

const TITLES: Record<Section, string> = { overview: 'Overview', competition: 'Competition', friends: 'Friends', profile: 'Profile' }

export function WorkspacePage({ token, onSignOut }: Props) {
  const { section, openSection } = useSection()
  const workout = useWorkoutButton()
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
    <Profile
      account={account}
      token={token}
      setup
      onSignOut={signOut}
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

  const selectSection = (next: Section) => {
    openSection(next)
    if (next === 'friends') void friends.refreshFriends()
  }

  return (
    <main className="workspace-page">
      {/* Pulling fetches the days that change, so it stays quick; the Sync button covers longer ranges. */}
      <PullToRefresh
        onRefresh={() => section === 'friends' ? friends.refreshFriends() : syncRecent()}
        refreshing={status.busy || friends.busy}
        disabled={!connected && section !== 'friends'}/>

      <WorkspaceHeader/>

      <div className="workspace-content">
        <h1 className="workspace-page-title">{TITLES[section]}</h1>

        <WorkoutCheckIn
          token={token}
          refreshVersion={competitionRefresh}
          starting={workout.starting}
          onStartingChange={workout.setStarting}
          prompt={section === 'competition'}
          onChange={refreshCompetition}/>

        {/* The profile shows these beside the health sources. */}
        {section !== 'profile' && <StatusMessages message={status.message} error={status.error}/>}
        {oura.connected && oura.needs_reconnect && <StatusMessages error="Oura stopped syncing. Reconnect it in your profile."/>}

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

        {section === 'competition' && (
          <CompetitionPanel
            token={token}
            username={account.username}
            friends={friends.friends}
            mockData={mockData}
            syncing={status.busy}
            refreshVersion={competitionRefresh}
            onSync={connected ? () => syncRecent() : undefined}/>
        )}

        {section === 'friends' && (
          <>
            <StatusMessages message={friends.message} error={friends.error}/>

            <FriendsSocial
              token={token}
              refreshVersion={competitionRefresh}
              username={account.username}
              friends={friends.friends}
              incoming={friends.requests.incoming}
              outgoing={friends.requests.outgoing}
              busy={friends.busy}
              onAdd={friends.sendRequest}
              onRespond={friends.respondToRequest}/>
          </>
        )}

        {section === 'profile' && (
          <Profile
            account={account}
            token={token}
            onSignOut={signOut}
            onSave={setAccount}
            onPasswordSet={() => setAccount(current => current && { ...current, has_password: true })}
            onThemeSaved={theme => setAccount(current => current && { ...current, theme })}
          >
            <HealthSources
              providers={providers}
              status={status}
              onSync={() => void syncRecent()}/>

            <WorkoutAlerts token={token}/>
          </Profile>
        )}
      </div>

      <WorkoutSession
        token={token}
        refreshVersion={competitionRefresh}
        open={workout.open}
        onOpenChange={workout.setOpen}
        onActiveChange={workout.setActive}
        onChange={refreshCompetition}/>

      <TabBar
        section={section}
        name={account.first_name || account.username}
        incomingCount={friends.requests.incoming.length}
        workout={workout.active}
        onSelect={selectSection}
        onWorkout={workout.press}/>
    </main>
  )
}
