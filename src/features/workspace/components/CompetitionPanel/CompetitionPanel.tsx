import { Button, Skeleton } from 'antd'
import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { DailyPace } from '@/features/workspace/components/CompetitionInsights/DailyPace'
import { Highlights } from '@/features/workspace/components/CompetitionInsights/Highlights'
import { CompetitorCards } from '@/features/workspace/components/Competitors/CompetitorCards'
import { CompetitorDetail } from '@/features/workspace/components/Competitors/CompetitorDetail'
import { WorkoutCheckIn } from '@/features/workspace/components/WorkoutCheckIn/WorkoutCheckIn'
import { WorkoutFeed } from '@/features/workspace/components/WorkoutFeed/WorkoutFeed'
import type { FriendSummary } from '@/features/workspace/types'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { defaultView, knownSections } from './competitionGoals'
import type { SectionKey } from './competitionGoals'
import { CompetitionCustomize } from './components/CompetitionCustomize'
import { CompetitionSettings } from './components/CompetitionSettings'
import { CompetitionToolbar } from './components/CompetitionToolbar'
import { Leaderboard } from './components/Leaderboard'
import { WeeklyProgress } from './components/WeeklyProgress'
import { YourGoals } from './components/YourGoals'
import { preferencesOf } from './preferences'
import type { Preferences } from './preferences'
import { useCompetition } from './useCompetition'
import './CompetitionPanel.css'

type Props = {
  token: string
  username?: string
  friends: FriendSummary[]
  mockData?: boolean
  syncing?: boolean
  refreshVersion?: number
  onSync?: () => Promise<void>
  onWorkoutChange?: () => void
}

export function CompetitionPanel({ token, username, friends, mockData, syncing, refreshVersion, onSync, onWorkoutChange }: Props) {
  const { competition, selected, setSelected, busy, error, load } = useCompetition(token, refreshVersion)
  const [draft, setDraft] = useState<Preferences | null>(null)
  const [dialog, setDialog] = useState<'settings' | 'customize' | null>(null)
  const [feedVersion, setFeedVersion] = useState(0)
  const [competitor, setCompetitor] = useState<string | null>(null)

  if (!competition) return (
    <section className="competition-screen">
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {busy ? <Skeleton active paragraph={{ rows: 7 }}/> : <Button onClick={() => load()}>Retry</Button>}
    </section>
  )

  const { participants } = competition
  const you = participants.find(person => person.is_you)
  const view = competition.view ? { ...competition.view, sections: knownSections(competition.view.sections) } : defaultView
  const disabled = busy || syncing

  const openSettings = () => {
    setDraft(preferencesOf(competition))
    setDialog('settings')
  }

  const save = async (preferences: Parameters<typeof load>[0]) => {
    if (await load(preferences)) setDialog(current => current === dialog ? null : current)
  }

  const workoutChanged = () => {
    setFeedVersion(value => value + 1)
    void load()
    onWorkoutChange?.()
  }

  const sections: Record<SectionKey, ReactNode> = {
    summary: you && (
      <WeeklyProgress
        you={you}
        participants={participants}
        goals={competition}/>
    ),
    competitors: (
      <CompetitorCards
        participants={participants}
        goals={competition}
        onOpen={setCompetitor}
        onAdd={openSettings}/>
    ),
    feed: (
      <WorkoutFeed
        token={token}
        username={username}
        refreshVersion={(refreshVersion ?? 0) + feedVersion}
        only={view.feed_scope === 'competitors' ? participants.map(person => person.username) : undefined}/>
    ),
    highlights: (
      <Highlights
        participants={participants}
        goals={competition}
        selected={selected}/>
    ),
    goals: (
      <YourGoals
        you={you}
        goals={competition}
        selected={selected}
        disabled={disabled}
        onSelect={setSelected}
        onEdit={openSettings}/>
    ),
    daily: (
      <DailyPace
        key={selected}
        participants={participants}
        goals={competition}
        selected={selected}
        onOpen={setCompetitor}/>
    ),
    leaderboard: (
      <Leaderboard
        participants={participants}
        goals={competition}
        selected={selected}
        disabled={disabled}
        onSelect={setSelected}
        onOpen={setCompetitor}
        onChooseCompetitors={openSettings}/>
    ),
  }

  return (
    <section className="competition-screen" aria-label="Competition dashboard">
      {error && !dialog && <StatusMessage kind="error">{error}</StatusMessage>}

      <CompetitionToolbar
        start={competition.start}
        end={competition.end}
        mockData={mockData}
        disabled={disabled}
        syncing={syncing}
        canSync={Boolean(onSync)}
        onRefresh={() => void (onSync ? onSync() : load())}
        onOpenSettings={openSettings}
        onCustomize={() => setDialog('customize')}
      >
        <WorkoutCheckIn
          token={token}
          refreshVersion={refreshVersion}
          onChange={workoutChanged}/>
      </CompetitionToolbar>

      {view.sections.map(key => (
        <div
          className="competition-section"
          key={key}
          data-section={key}
        >
          {sections[key]}
        </div>
      ))}

      {view.sections.length === 0 && (
        <div className="competition-invite competition-empty-view">
          <p>All competition sections are hidden.</p>
          <Button icon={<SlidersHorizontal size={16}/>} onClick={() => setDialog('customize')}>Customize view</Button>
        </div>
      )}

      <CompetitionSettings
        open={dialog === 'settings'}
        friends={friends}
        draft={draft}
        saving={busy}
        error={error}
        onChange={setDraft}
        onCancel={() => setDialog(null)}
        onSave={() => void (draft && save(draft))}/>

      <CompetitorDetail
        token={token}
        username={competitor}
        participants={participants}
        goals={competition}
        since={competition.start}
        onClose={() => setCompetitor(null)}/>

      <CompetitionCustomize
        open={dialog === 'customize'}
        view={view}
        saving={busy}
        error={error}
        onCancel={() => setDialog(null)}
        onSave={next => void save({ ...preferencesOf(competition), view: next })}/>
    </section>
  )
}
