import { Button, Checkbox, InputNumber, Modal, Select, Skeleton } from 'antd'
import { ArrowUpRight, Check, ChevronRight, RefreshCw, Settings2, SlidersHorizontal, Trophy, UserRoundPlus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { apiRequest } from '@/shared/api/client'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import type { FriendSummary } from '@/features/workspace/types'
import { WorkoutCheckIn } from '@/features/workspace/components/WorkoutCheckIn/WorkoutCheckIn'
import { WorkoutFeed } from '@/features/workspace/components/WorkoutFeed/WorkoutFeed'
import { DailyPace } from '@/features/workspace/components/CompetitionInsights/DailyPace'
import { Highlights } from '@/features/workspace/components/CompetitionInsights/Highlights'
import { CompetitorCards } from '@/features/workspace/components/Competitors/CompetitorCards'
import { CompetitorDetail } from '@/features/workspace/components/Competitors/CompetitorDetail'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { GoalRing } from '@/features/workspace/components/GoalRings/GoalRing'
import { CompetitionCustomize } from './CompetitionCustomize'
import { dateLabel, defaultView, hasData, knownSections, metrics, number, progress, score } from './competitionGoals'
import type { CompetitionView, Goals, MetricKey, Participant } from './competitionGoals'
import './CompetitionPanel.css'

type Preferences = Goals & {
  friends: string[]
  share_progress: boolean
  share_extended_progress: boolean
}
type Competition = Preferences & {
  start: string
  end: string
  participants: Participant[]
  view?: CompetitionView
}

function preferencesOf(competition: Competition): Preferences {
  return {
    friends: competition.friends,
    step_goal: competition.step_goal,
    calorie_goal: competition.calorie_goal,
    workout_goal: competition.workout_goal,
    sleep_goal: competition.sleep_goal,
    distance_goal: competition.distance_goal,
    share_progress: competition.share_progress,
    share_extended_progress: competition.share_extended_progress,
  }
}

export function CompetitionPanel({ token, username, friends, mockData, onSync, syncing, refreshVersion, onWorkoutChange }: { token: string; username?: string; friends: FriendSummary[]; mockData?: boolean; onSync?: () => Promise<void>; syncing?: boolean; refreshVersion?: number; onWorkoutChange?: () => void }) {
  const [competition, setCompetition] = useState<Competition | null>(null)
  const [draft, setDraft] = useState<Preferences | null>(null)
  const [selected, setSelected] = useState<MetricKey | 'overall'>('overall')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [feedVersion, setFeedVersion] = useState(0)
  const [competitor, setCompetitor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const appliedDefault = useRef(false)

  const load = useCallback(async (preferences?: Preferences & { view?: CompetitionView }) => {
    setBusy(true)
    setError('')

    try {
      const result = await apiRequest<Competition>('/competition/', token, preferences ? {
        method: 'PUT', body: JSON.stringify(preferences),
      } : {})

      setCompetition(result)

      if (!appliedDefault.current || preferences?.view) {
        appliedDefault.current = true
        setSelected(result.view?.metric ?? 'overall')
      }

      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load competition.')
      return false
    } finally {
      setBusy(false)
    }
  }, [token])

  useEffect(() => { void load() }, [load, refreshVersion])

  function openSettings() {
    if (competition) setDraft(preferencesOf(competition))
    setSettingsOpen(true)
  }

  if (!competition) return (
    <section className="competition-screen">
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {busy ? <Skeleton active paragraph={{ rows: 7 }}/> : <Button onClick={() => load()}>Retry</Button>}
    </section>
  )

  const you = competition.participants.find(person => person.is_you)
  const activeMetric = metrics.find(metric => metric.key === selected)
  const complete = you ? metrics.filter(metric => (you[metric.key] ?? 0) >= competition[metric.goal]).length : 0

  const ranked = competition.participants.map(person => ({
    person,
    value: activeMetric ? person[activeMetric.key] : hasData(person) ? score(person, competition) : null,
  })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.person.username.localeCompare(b.person.username))

  const overallScore = you && hasData(you) ? score(you, competition) : null

  const place = overallScore == null ? null : 1 + competition.participants.filter(person =>
    hasData(person) && score(person, competition) > overallScore
  ).length

  const view = competition.view ? { ...competition.view, sections: knownSections(competition.view.sections) } : defaultView
  const participantNames = competition.participants.map(person => person.username)

  const sections: Record<CompetitionView['sections'][number], ReactNode> = {
    summary: you && (
      <section className="competition-hero" aria-label="Your weekly progress">
        <div className="competition-hero-copy">
          <div className="competition-hero-label"><Trophy size={17}/> Your activity</div>
          <h2>Weekly progress</h2>
          <p>{complete === metrics.length ? 'You reached every goal this week.' : `${complete} of ${metrics.length} weekly goals reached`}</p>

          <div className="competition-hero-stats">
            <div><strong>{place == null ? '—' : `#${place}`}</strong><span>Overall rank</span></div>
            <div><strong>{competition.participants.length}</strong><span>Competitors</span></div>
            <div><strong>{you.check_ins ?? 0}</strong><span>Check-ins</span></div>
          </div>
        </div>

        <ActivityRings person={you} goals={competition}/>

        <div className="competition-hero-legend">
          {metrics.map(metric => <div key={metric.key}><i style={{ background: metric.bright }}/><span>{metric.name}</span><strong>{you[metric.key] == null ? '—' : `${Math.floor(progress(you[metric.key], competition[metric.goal]))}%`}</strong></div>)}
        </div>
      </section>
    ),
    competitors: <CompetitorCards
      participants={competition.participants}
      goals={competition}
      onOpen={setCompetitor}
      onAdd={openSettings}/>,
    feed: <WorkoutFeed
      token={token}
      username={username}
      refreshVersion={(refreshVersion ?? 0) + feedVersion}
      only={view.feed_scope === 'competitors' ? participantNames : undefined}/>,
    highlights: <Highlights
      participants={competition.participants}
      goals={competition}
      selected={selected}/>,
    goals: <>
      <div className="competition-section-heading">
        <h2>Your goals</h2>

        <Button
          type="text"
          icon={<ArrowUpRight size={15}/>}
          disabled={busy || syncing}
          onClick={openSettings}
        >
          Edit targets
        </Button>
      </div>

      <div className="competition-goals">
        {metrics.map(metric => {
          const value = you?.[metric.key] ?? null
          const percent = progress(value, competition[metric.goal])
          const Icon = metric.icon
          return (
            <button
              type="button"
              key={metric.key}
              className="competition-goal"
              aria-pressed={selected === metric.key}
              style={{ '--metric-color': metric.color } as CSSProperties}
              onClick={() => setSelected(metric.key)}
            >
              <div className="competition-goal-top"><span>{metric.name}</span><Icon size={17}/></div>

              <GoalRing percent={percent} color={metric.color}>
                {percent >= 100 ? <Check size={21}/> : <strong>{value == null ? '—' : `${Math.floor(percent)}%`}</strong>}
              </GoalRing>

              <div className="competition-goal-value">{value == null ? '—' : number.format(value)} <span>{metric.unit}</span></div>
              <div className="competition-goal-target">Goal {number.format(competition[metric.goal])} {metric.unit}</div>
            </button>
          )
        })}
      </div>
    </>,
    daily: <DailyPace
      key={selected}
      participants={competition.participants}
      goals={competition}
      selected={selected}
      onOpen={setCompetitor}/>,
    leaderboard: <section className="competition-board" aria-label="Competition leaderboard">
      <div className="competition-board-heading">
        <div><h2>Leaderboard</h2><p>{activeMetric ? activeMetric.label : 'Balanced progress across all five goals'}</p></div>

        <Button
          icon={<UserRoundPlus size={16}/>}
          disabled={busy || syncing}
          onClick={openSettings}
        >
          Choose competitors
        </Button>
      </div>

      <div
        className="competition-filters"
        role="group"
        aria-label="Leaderboard metric"
      >
        {[{ key: 'overall', name: 'Overall' }, ...metrics].map(metric => (
          <button
            key={metric.key}
            type="button"
            aria-pressed={selected === metric.key}
            onClick={() => setSelected(metric.key as MetricKey | 'overall')}
          >
            {metric.name}
          </button>
        ))}
      </div>

      <div className="competition-board-columns"><span>Rank / competitor</span><span>{activeMetric ? activeMetric.label : 'Goal score'}</span></div>

      {ranked.map(({ person, value }) => (
        <button
          type="button"
          className={`competition-row ${person.is_you ? 'competition-row-you' : ''}`}
          key={person.username}
          title={`View ${person.is_you ? 'your' : `${person.username}'s`} week`}
          onClick={() => setCompetitor(person.username)}
        >
          <span className="competition-rank">{value == null ? '–' : ranked.findIndex(item => item.value === value) + 1}</span>

          <ActivityRings
            person={person}
            goals={competition}
            small/>

          <div className="competition-person">
            <strong>{person.username} {person.is_you && <span>You</span>}</strong>
            <small>{!person.is_you && (activeMetric ? (activeMetric.key === 'steps' ? !person.sharing : !person.share_extended_progress) : !person.sharing && !person.share_extended_progress) ? 'Sharing is off' : value == null ? 'No synced data' : activeMetric ? `${Math.floor(progress(value, competition[activeMetric.goal]))}% of goal` : `${metrics.filter(metric => (person[metric.key] ?? 0) >= competition[metric.goal]).length} goals reached`}</small>
          </div>

          <div className="competition-row-result">
            <strong>{value == null ? '—' : activeMetric ? `${number.format(value)} ${activeMetric.unit}` : `${value}%`}</strong>

            {value != null && (
              <div className="competition-meter" style={{ '--meter-color': activeMetric?.color ?? '#7657c0' } as CSSProperties}>
                <i style={{ width: `${activeMetric ? progress(value, competition[activeMetric.goal]) : value}%` }}/>
              </div>
            )}
          </div>

          <ChevronRight
            className="competition-row-open"
            size={15}
            aria-hidden="true"/>
        </button>
      ))}

      {competition.participants.length === 1 && (
        <div className="competition-invite">
          <p>Ready for some friendly competition?</p>

          <Button
            type="primary"
            icon={<UserRoundPlus size={16}/>}
            disabled={busy || syncing}
            onClick={openSettings}
          >
            Add friends
          </Button>
        </div>
      )}

      {!activeMetric && <p className="competition-scoring-note">Each goal contributes up to 20 points. Missing or unshared metrics contribute zero.</p>}
    </section>,
  }

  return (
    <section className="competition-screen" aria-label="Competition dashboard">
      {error && !settingsOpen && !customizeOpen && <StatusMessage kind="error">{error}</StatusMessage>}

      <div className="competition-toolbar">
        <div className="competition-period"><span className="competition-live-dot"/> Last 7 days {mockData && <span>· Sample data</span>} <span>·</span> {dateLabel(competition.start)} – {dateLabel(competition.end)}</div>

        <div className="competition-actions">
          <WorkoutCheckIn
            token={token}
            refreshVersion={refreshVersion}
            onChange={() => { setFeedVersion(value => value + 1); void load(); onWorkoutChange?.() }}/>

          <Button
            className="competition-refresh"
            icon={<RefreshCw size={16}/>}
            aria-label={onSync ? 'Sync your data' : 'Refresh competition'}
            disabled={busy || syncing}
            loading={syncing}
            onClick={() => onSync ? onSync() : load()}
          >
            <span className="competition-action-label">{onSync ? 'Sync' : 'Refresh'}</span>
          </Button>

          <Button
            aria-label="Goals & friends"
            icon={<Settings2 size={16}/>}
            disabled={busy || syncing}
            onClick={openSettings}
          >
            <span className="competition-action-label">Goals & friends</span><span className="competition-action-short">Goals</span>
          </Button>

          <Button
            aria-label="Customize competition"
            icon={<SlidersHorizontal size={16}/>}
            disabled={busy || syncing}
            onClick={() => setCustomizeOpen(true)}
          >
            <span className="competition-action-label">Customize</span>
          </Button>
        </div>
      </div>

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
          <Button icon={<SlidersHorizontal size={16}/>} onClick={() => setCustomizeOpen(true)}>Customize view</Button>
        </div>
      )}

      <Modal
        className="workspace-modal"
        title="Goals & friends"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        onOk={async () => { if (draft && await load(draft)) setSettingsOpen(false) }}
        okText="Save competition"
        confirmLoading={busy}
        destroyOnHidden
      >
        {error && <StatusMessage kind="error">{error}</StatusMessage>}

        {draft && (
          <div className="competition-settings">
            <label htmlFor="competition-friends">Friends in your competition</label>

            <Select
              id="competition-friends"
              mode="multiple"
              placeholder="Select accepted friends"
              options={friends.map(friend => ({ value: friend.username, label: friend.username }))}
              value={draft.friends}
              onChange={value => setDraft({ ...draft, friends: value })}/>

            {!friends.length && <p>Add friends using the Friends icon in the navbar.</p>}
            <h3>Weekly targets</h3>

            <div className="competition-goal-inputs">
              {metrics.map(metric => (
                <label key={metric.key}>
                  <span>{metric.label} ({metric.unit})</span>

                  <InputNumber
                    min={1}
                    max={metric.max}
                    precision={0}
                    value={draft[metric.goal]}
                    onChange={value => value !== null && setDraft({ ...draft, [metric.goal]: value })}/>
                </label>
              ))}
            </div>

            <h3>Progress sharing</h3>

            <Checkbox checked={draft.share_progress} onChange={event => setDraft({ ...draft, share_progress: event.target.checked })}>
              Share my seven-day step total with accepted friends
            </Checkbox>

            <Checkbox checked={draft.share_extended_progress} onChange={event => setDraft({ ...draft, share_extended_progress: event.target.checked })}>
              Share my calorie, workout, sleep and distance totals with accepted friends
            </Checkbox>
          </div>
        )}
      </Modal>

      <CompetitorDetail
        token={token}
        username={competitor}
        participants={competition.participants}
        goals={competition}
        since={competition.start}
        onClose={() => setCompetitor(null)}/>

      <CompetitionCustomize
        open={customizeOpen}
        view={view}
        saving={busy}
        onCancel={() => setCustomizeOpen(false)}
        onSave={async next => { if (await load({ ...preferencesOf(competition), view: next })) setCustomizeOpen(false) }}/>
    </section>
  )
}
