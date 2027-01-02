import { Avatar, Button, Modal, Skeleton } from 'antd'
import { Camera, ChevronRight, Lock, UserRoundPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { apiRequest } from '@/shared/api/client'
import { WorkoutFeed } from '@/features/workspace/components/WorkoutFeed/WorkoutFeed'
import { workoutIcon, workoutName, workoutTimeLabel } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import type { WorkoutResults } from '@/features/workspace/components/WorkoutCheckIn/types'
import { ActivityRings } from './GoalRings'
import { compact, dateLabel, hasData, metricShared, metrics, number, overallRank, progress, score, weekdayLabel } from './competitionGoals'
import type { Goals, MetricKey, Participant } from './competitionGoals'

type Workout = WorkoutResults & { id: string; date: string; type: string; started_at?: string | null }
type FriendActivity = { state: 'loading' } | { state: 'private' } | { state: 'ready'; workouts: Workout[] }

const initial = (username: string) => username.slice(0, 1).toUpperCase()
const sharedAny = (person: Participant) => metrics.some(metric => metricShared(person, metric.key))

function scoreGap(person: Participant, you: Participant | undefined, goals: Goals) {
  if (!you || person.is_you || !hasData(person)) return null
  return score(person, goals) - (hasData(you) ? score(you, goals) : 0)
}

function gapLabel(gap: number | null) {
  if (gap == null) return null
  if (gap === 0) return 'Tied with you'
  return gap > 0 ? `${gap} pts ahead of you` : `${-gap} pts behind you`
}

export function CompetitorCards({ participants, goals, onOpen, onAdd }: {
  participants: Participant[]; goals: Goals; onOpen: (username: string) => void; onAdd: () => void
}) {
  const you = participants.find(person => person.is_you)

  const friends = participants.filter(person => !person.is_you)
    .sort((a, b) => (hasData(b) ? score(b, goals) : -1) - (hasData(a) ? score(a, goals) : -1) || a.username.localeCompare(b.username))

  return (
    <section className="competition-competitors" aria-labelledby="competition-competitors-title">
      <div className="competition-section-heading">
        <h2 id="competition-competitors-title">Competitors</h2>

        <Button
          type="text"
          icon={<UserRoundPlus size={15}/>}
          onClick={onAdd}
        >
          Add
        </Button>
      </div>

      {friends.length === 0 ? (
        <div className="competition-invite competition-empty-view">
          <p>Add friends to your competition to compare your week with theirs.</p>

          <Button
            type="primary"
            icon={<UserRoundPlus size={16}/>}
            onClick={onAdd}
          >
            Add friends
          </Button>
        </div>
      ) : (
        <div className="competition-competitor-cards">
          {friends.map(person => {
            const rank = overallRank(person, participants, goals)
            const gap = scoreGap(person, you, goals)
            return (
              <button
                type="button"
                className="competition-competitor"
                key={person.username}
                onClick={() => onOpen(person.username)}
                aria-label={`Open ${person.username}'s competition details`}
              >
                <div className="competition-competitor-top">
                  <Avatar size={34}>{initial(person.username)}</Avatar>
                  <div><strong>{person.username}</strong><small>{rank == null ? 'Unranked' : `#${rank} overall`} · {hasData(person) ? `${score(person, goals)} pts` : '— pts'}</small></div>
                  <ChevronRight size={16} aria-hidden="true"/>
                </div>

                <div className="competition-competitor-body">
                  <ActivityRings
                    person={person}
                    goals={goals}
                    small/>

                  <dl>
                    {metrics.map(metric => (
                      <div key={metric.key} style={{ '--metric-color': metric.color } as CSSProperties}>
                        <dt><metric.icon size={12} aria-hidden="true"/>{metric.name}</dt>
                        <dd>{!metricShared(person, metric.key) ? <Lock size={11} aria-label="Not shared"/> : person[metric.key] == null ? '—' : compact.format(person[metric.key]!)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="competition-competitor-foot">
                  <span className={gap == null ? '' : gap > 0 ? 'competition-gap-ahead' : 'competition-gap-behind'}>
                    {sharedAny(person) ? gapLabel(gap) ?? 'No synced data yet' : 'Sharing is off'}
                  </span>

                  <span><Camera size={12} aria-hidden="true"/> {person.check_ins ?? 0}</span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function HeadToHead({ person, you, goals }: { person: Participant; you: Participant; goals: Goals }) {
  return (
    <section className="competitor-detail-block" aria-label="Head-to-head">
      <h3>Head-to-head</h3>
      <div className="competitor-h2h-legend"><span><i className="competitor-them"/>{person.username}</span><span><i className="competitor-you"/>You</span></div>

      {metrics.map(metric => {
        const shared = metricShared(person, metric.key)
        const theirs = shared ? person[metric.key] : null
        const yours = you[metric.key]
        const scale = Math.max(goals[metric.goal], theirs ?? 0, yours ?? 0)
        const diff = theirs != null && yours != null ? theirs - yours : null
        return (
          <div
            className="competitor-h2h-row"
            key={metric.key}
            style={{ '--metric-color': metric.color } as CSSProperties}
          >
            <div className="competitor-h2h-label">
              <metric.icon size={15} aria-hidden="true"/>
              <span>{metric.label}</span>
              <small>{!shared ? 'Not shared' : diff == null ? 'No data' : diff === 0 ? 'Even' : `${diff > 0 ? 'They lead by' : 'You lead by'} ${number.format(Math.abs(diff))} ${metric.unit}`}</small>
            </div>

            <div className="competitor-h2h-bars">
              <div><i className="competitor-them" style={{ width: `${(theirs ?? 0) / scale * 100}%` }}/><strong>{theirs == null ? '—' : number.format(theirs)}</strong></div>
              <div><i className="competitor-you" style={{ width: `${(yours ?? 0) / scale * 100}%` }}/><strong>{yours == null ? '—' : number.format(yours)}</strong></div>
            </div>
          </div>
        )
      })}
    </section>
  )
}

function DailyComparison({ person, you, goals }: { person: Participant; you?: Participant; goals: Goals }) {
  const [metricKey, setMetricKey] = useState<MetricKey>(() =>
    metricShared(person, 'steps') ? 'steps' : metrics.find(metric => metricShared(person, metric.key))?.key ?? 'steps')

  const metric = metrics.find(item => item.key === metricKey)!
  const shared = metricShared(person, metric.key)
  const compareYou = you && !person.is_you ? you : undefined
  const days = person.days ?? []
  const target = goals[metric.goal] / 7
  const peak = Math.max(target, ...days.map(day => day[metric.key] ?? 0), ...(compareYou?.days ?? []).map(day => day[metric.key] ?? 0))
  return (
    <section className="competitor-detail-block" aria-label="Daily comparison">
      <h3>Day by day</h3>

      <div
        className="competition-filters"
        role="group"
        aria-label="Daily comparison metric"
      >
        {metrics.map(item => (
          <button
            key={item.key}
            type="button"
            aria-pressed={metricKey === item.key}
            onClick={() => setMetricKey(item.key)}
          >
            {item.name}
          </button>
        ))}
      </div>

      {!shared ? <p className="competitor-note"><Lock size={13} aria-hidden="true"/> {person.username} isn't sharing {metric.label.toLowerCase()}.</p> : (
        <div className="competitor-days" style={{ '--metric-color': metric.color, '--target': `${target / peak * 100}%` } as CSSProperties}>
          {days.map(day => {
            const theirs = day[metric.key]
            const yours = compareYou?.days?.find(item => item.date === day.date)?.[metric.key] ?? null
            return (
              <div
                className="competitor-day"
                key={day.date}
                title={`${weekdayLabel(day.date)} ${dateLabel(day.date)}: ${theirs == null ? 'no data' : `${number.format(theirs)} ${metric.unit}`}${compareYou ? ` · you ${yours == null ? 'no data' : number.format(yours)}` : ''}`}
              >
                <div className="competitor-day-bars">
                  <i className="competitor-them" style={{ height: `${(theirs ?? 0) / peak * 100}%` }}/>
                  {compareYou && <i className="competitor-you" style={{ height: `${(yours ?? 0) / peak * 100}%` }}/>}
                </div>

                <strong>{theirs == null ? '–' : compact.format(theirs)}</strong>
                <span>{weekdayLabel(day.date)}</span>
              </div>
            )
          })}
        </div>
      )}

      {shared && <p className="competitor-note">Dashed line: daily share of the weekly goal ({compact.format(target)} {metric.unit}).</p>}
    </section>
  )
}

function RecentWorkouts({ token, person, since }: { token: string; person: Participant; since: string }) {
  const [activity, setActivity] = useState<FriendActivity>({ state: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setActivity({ state: 'loading' })
    apiRequest<{ workouts: Workout[] }>(`/friends/activity/${encodeURIComponent(person.username)}/`, token, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setActivity({ state: 'ready', workouts: result.workouts.filter(item => item.date >= since) }) })
      .catch(() => { if (!controller.signal.aborted) setActivity({ state: 'private' }) })
    return () => controller.abort()
  }, [token, person.username, since])
  return (
    <section className="competitor-detail-block" aria-label="Workouts this week">
      <h3>Workouts this week</h3>

      {activity.state === 'loading' ? (
        <Skeleton
          active
          paragraph={{ rows: 2 }}
          title={false}/>
      ) :
        activity.state === 'private' ? <p className="competitor-note"><Lock size={13} aria-hidden="true"/> {person.username} keeps their workout list private. Check-in photos still appear below.</p> :
          activity.workouts.length === 0 ? <p className="competitor-note">No recorded workouts this week, apart from any photo check-ins below.</p> : (
            <ul className="competitor-workouts">
              {activity.workouts.map(workout => {
                const Icon = workoutIcon(workout.type)

                const summary = [
                  workout.minutes != null && `${number.format(workout.minutes)} min`,
                  workout.calories != null && `${number.format(workout.calories)} kcal`,
                  workout.distance != null && `${number.format(workout.distance)} km`,
                ].filter(Boolean).join(' · ')

                return (
                  <li key={workout.id}>
                    <span className="workout-feed-icon"><Icon size={16} aria-hidden="true"/></span>
                    <div><strong>{workoutName(workout.type)}</strong><small>{summary || 'No results recorded'}</small></div>

                    {workout.started_at
                      ? <time dateTime={workout.started_at}>{workoutTimeLabel(workout.started_at)}</time>
                      : <time dateTime={workout.date}>{weekdayLabel(workout.date)} {dateLabel(workout.date)}</time>}
                  </li>
                )
              })}
            </ul>
          )}
    </section>
  )
}

export function CompetitorDetail({ token, username, participants, goals, since, onClose }: {
  token: string; username: string | null; participants: Participant[]; goals: Goals; since: string; onClose: () => void
}) {
  const person = participants.find(item => item.username === username)
  const you = participants.find(item => item.is_you)
  const rank = person ? overallRank(person, participants, goals) : null
  const gap = person ? scoreGap(person, you, goals) : null
  return (
    <Modal
      className="workspace-modal competitor-modal"
      width={720}
      open={Boolean(person)}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      title={person ? person.is_you ? 'Your week' : `${person.username}'s week` : ''}
    >
      {person && (
        <div className="competitor-detail">
          <section className="competitor-hero">
            <Avatar size={52}>{initial(person.username)}</Avatar>

            <div>
              <h2>{person.is_you ? 'You' : person.username}</h2>
              <p>{rank == null ? 'Unranked' : `#${rank} of ${participants.length}`} · {hasData(person) ? `${score(person, goals)} points` : 'No points yet'}</p>
              {gapLabel(gap) && <p className={gap! > 0 ? 'competition-gap-ahead' : 'competition-gap-behind'}>{gapLabel(gap)}</p>}
            </div>

            <ActivityRings person={person} goals={goals}/>
          </section>

          <div className="competitor-stats">
            {metrics.map(metric => (
              <div key={metric.key} style={{ '--metric-color': metric.color } as CSSProperties}>
                <metric.icon size={15} aria-hidden="true"/>
                <span>{metric.label}</span>

                <strong>
                  {!metricShared(person, metric.key) ? 'Private' : person[metric.key] == null ? '—' : `${number.format(person[metric.key]!)}`}
                  {metricShared(person, metric.key) && person[metric.key] != null && <small> {metric.unit}</small>}
                </strong>

                <small>{metricShared(person, metric.key) && person[metric.key] != null ? `${Math.floor(progress(person[metric.key], goals[metric.goal]))}% of goal` : ' '}</small>
              </div>
            ))}

            <div><Camera size={15} aria-hidden="true"/><span>Check-ins</span><strong>{person.check_ins ?? 0}</strong><small>Photo posts this week</small></div>
          </div>

          {!person.is_you && you && (
            <HeadToHead
              person={person}
              you={you}
              goals={goals}/>
          )}

          <DailyComparison
            person={person}
            you={you}
            goals={goals}/>

          {!person.is_you && (
            <RecentWorkouts
              token={token}
              person={person}
              since={since}/>
          )}

          <WorkoutFeed
            token={token}
            username={you?.username}
            only={[person.username]}
            title={person.is_you ? 'Your posts' : `${person.username}'s posts`}
            description="Workout check-ins · last 30 days"/>

          <p className="competitor-note">Progress is measured against your weekly goals so everyone is compared on the same targets.</p>
        </div>
      )}
    </Modal>
  )
}
