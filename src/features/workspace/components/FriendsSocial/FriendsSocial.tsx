import { Avatar, Button, Popconfirm, Segmented, Skeleton, Switch } from 'antd'
import { ArrowLeft, ChevronRight, RefreshCw, Trash2, UsersRound } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { apiRequest } from '@/shared/api/client'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { FriendsPanel } from '@/features/workspace/components/FriendsPanel/FriendsPanel'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { GoalRing } from '@/features/workspace/components/GoalRings/GoalRing'
import { dateLabel, metrics, number, progress } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, MetricTotals } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { FriendRequest, FriendSummary } from '@/features/workspace/types'
import { CheckInPhotos } from '@/features/workspace/components/WorkoutCheckIn/CheckInPhotos'
import type { CheckIn, WorkoutResults } from '@/features/workspace/components/WorkoutCheckIn/types'
import { checkinTime, workoutIcon, workoutName, workoutTimeLabel } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import './FriendsSocial.css'

type Workout = WorkoutResults & {
  id: string
  username: string
  date: string
  type: string
  started_at?: string | null
}
type SocialFriend = { username: string; sharing: boolean }
type Feed = { share_activity: boolean; friends: SocialFriend[]; workouts: Workout[]; check_ins?: CheckIn[] }
type Overview = {
  username: string
  start: string
  end: string
  goals: Goals
  totals: MetricTotals
  days: (MetricTotals & { date: string })[]
  workouts: Workout[]
  check_ins?: CheckIn[]
}
type Props = {
  token: string
  username?: string
  friends: FriendSummary[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
  busy?: boolean
  onAdd: (username: string) => Promise<void>
  onRespond: (requestId: number, action: 'accept' | 'decline') => Promise<void>
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

function initials(username: string) {
  return username.slice(0, 1).toUpperCase()
}

function WorkoutTime({ date, startedAt }: { date: string; startedAt?: string | null }) {
  return startedAt ? <time dateTime={startedAt}>{workoutTimeLabel(startedAt)}</time> : <time dateTime={date}>{dateLabel(date)}</time>
}

function WorkoutHeading({ type }: { type: string }) {
  const Icon = workoutIcon(type)
  return (
    <div className="social-workout-main">
      <div className="social-workout-icon"><Icon size={24} aria-hidden="true"/></div>
      <h4>{workoutName(type)}</h4>
    </div>
  )
}

function WorkoutReadings({ results }: { results: WorkoutResults }) {
  const readings = [
    { value: results.minutes, unit: 'min', label: 'Duration' },
    { value: results.calories, unit: 'kcal', label: 'Energy' },
    { value: results.distance, unit: 'km', label: 'Distance' },
  ].filter(item => item.value != null)

  return readings.length > 0 ? (
    <dl className="social-workout-readings">
      {readings.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{number.format(item.value!)} <small>{item.unit}</small></dd></div>)}
    </dl>
  ) : null
}

function WorkoutCard({ workout, onOpenFriend }: { workout: Workout; onOpenFriend?: (username: string) => void }) {
  return (
    <article className="social-workout">
      <div className="social-workout-header">
        {onOpenFriend ? (
          <button
            className="social-workout-author"
            type="button"
            onClick={() => onOpenFriend(workout.username)}
          >
            <Avatar size={36}>{initials(workout.username)}</Avatar>
            <strong>{workout.username}</strong>
            <ChevronRight size={15} aria-hidden="true"/>
          </button>
        ) : <span className="social-workout-date"><WorkoutTime date={workout.date} startedAt={workout.started_at}/></span>}

        {onOpenFriend && <WorkoutTime date={workout.date} startedAt={workout.started_at}/>}
      </div>

      <WorkoutHeading type={workout.type}/>
      <WorkoutReadings results={workout}/>
    </article>
  )
}

function PhotoPost({ checkin, token, username, onOpenFriend, onRemove }: {
  checkin: CheckIn; token: string; username?: string; onOpenFriend?: (username: string) => void; onRemove?: (id: number) => void
}) {
  const own = checkin.username === username
  return (
    <article className="social-workout social-photo-post">
      <div className="social-workout-header">
        {onOpenFriend && !own ? (
          <button
            type="button"
            className="social-workout-author"
            onClick={() => onOpenFriend(checkin.username)}
          >
            <Avatar size={36}>{initials(checkin.username)}</Avatar><strong>{checkin.username}</strong><ChevronRight size={15}/>
          </button>
        ) : <div className="social-workout-author"><Avatar size={36}>{initials(checkin.username)}</Avatar><strong>{own ? 'You' : checkin.username}</strong></div>}

        <time dateTime={checkinTime(checkin)}>{workoutTimeLabel(checkinTime(checkin))}</time>

        {own && onRemove && (
          <Popconfirm
            title="Remove this photo check-in?"
            onConfirm={() => onRemove(checkin.id)}
            okText="Remove"
          >
            <Button
              type="text"
              icon={<Trash2 size={16}/>}
              aria-label="Remove check-in"/>
          </Popconfirm>
        )}
      </div>

      <WorkoutHeading type={checkin.type}/>
      <CheckInPhotos token={token} checkin={checkin}/>
      {checkin.caption && <p className="social-caption">{checkin.caption}</p>}

      {checkin.results && Object.values(checkin.results).some(value => value != null)
        ? <WorkoutReadings results={checkin.results}/>
        : <p className="social-results-pending">{checkin.results_shared === false ? 'Workout results are private.' : 'Workout results will appear after sync.'}</p>}
    </article>
  )
}

function WorkoutList({ workouts, checkIns = [], token, username, onOpenFriend, onRemove }: {
  workouts: Workout[]; checkIns?: CheckIn[]; token: string; username?: string
  onOpenFriend?: (username: string) => void; onRemove?: (id: number) => void
}) {
  const [visible, setVisible] = useState(8)
  const more = useRef<HTMLDivElement>(null)

  const posts = [
    ...workouts.map(workout => ({ key: 'workout-' + workout.id, date: workout.started_at ?? workout.date, workout })),
    ...checkIns.map(checkin => ({ key: 'checkin-' + checkin.id, date: checkin.posted_at ?? checkin.date, checkin })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))

  useEffect(() => {
    if (!more.current || visible >= posts.length || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setVisible(current => current + 8)
    }, { rootMargin: '200px' })

    observer.observe(more.current)
    return () => observer.disconnect()
  }, [visible, posts.length])

  return (
    <div className="social-workout-list">
      {posts.length ? posts.slice(0, visible).map(post => 'workout' in post ? (
        <WorkoutCard
          key={post.key}
          workout={post.workout}
          onOpenFriend={onOpenFriend}/>
      ) : (
        <PhotoPost
          key={post.key}
          checkin={post.checkin}
          token={token}
          username={username}
          onOpenFriend={onOpenFriend}
          onRemove={onRemove}/>
      )) :
        <p className="social-empty">No shared workouts in the last 30 days.</p>}

      {posts.length > visible && <div ref={more}><Button block onClick={() => setVisible(current => current + 8)}>Show more activity</Button></div>}
    </div>
  )
}

function FriendOverview({ token, username, onBack }: { token: string; username: string; onBack: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [date, setDate] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    apiRequest<Overview>(`/friends/activity/${encodeURIComponent(username)}/`, token, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        setOverview(result)
        setDate(result.end)
      }).catch(caught => {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Could not load this friend.')
      })
    return () => controller.abort()
  }, [token, username])

  const day = overview?.days.find(item => item.date === date)
  return (
    <section className="social-overview" aria-label={`${username}'s overview`}>
      <Button
        type="text"
        className="social-back"
        icon={<ArrowLeft size={17}/>}
        onClick={onBack}
      >
        Back to activity
      </Button>

      <div className="social-profile-heading">
        <Avatar size={48}>{initials(username)}</Avatar>
        <div><h2>{username}</h2><small>Shared overview</small></div>
      </div>

      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {!overview && !error && <Skeleton active paragraph={{ rows: 6 }}/>}

      {overview && (
        <>
          <section className="social-weekly" aria-label="Weekly progress">
            <div>
              <h3>Weekly progress</h3>
              <p>{dateLabel(overview.start)} – {dateLabel(overview.end)}</p>
              <strong>{metrics.filter(metric => (overview.totals[metric.key] ?? 0) >= overview.goals[metric.goal]).length} of {metrics.length} goals reached</strong>
            </div>

            <ActivityRings person={overview.totals} goals={overview.goals}/>

            <div className="social-weekly-legend">
              {metrics.map(metric => (
                <div key={metric.key}>
                  <i style={{ background: metric.bright }}/>
                  <span>{metric.name}</span>
                  <strong>{overview.totals[metric.key] == null ? '—' : `${Math.floor(progress(overview.totals[metric.key], overview.goals[metric.goal]))}%`}</strong>
                </div>
              ))}
            </div>
          </section>

          <div className="social-goals">
            {metrics.map(metric => (
              <div className="social-goal" key={metric.key}>
                <GoalRing percent={progress(overview.totals[metric.key], overview.goals[metric.goal])} color={metric.color}>
                  <metric.icon size={18} aria-hidden="true"/>
                </GoalRing>

                <span>{metric.label}</span>
                <strong>{overview.totals[metric.key] == null ? '—' : number.format(overview.totals[metric.key]!)} <small>{metric.unit}</small></strong>
                <small>Goal {number.format(overview.goals[metric.goal])}</small>
              </div>
            ))}
          </div>

          <section className="social-daily" aria-label="Daily activity">
            <h3>Daily activity</h3>

            <div
              className="social-days"
              role="group"
              aria-label="Choose activity date"
            >
              {overview.days.map(item => (
                <button
                  key={item.date}
                  type="button"
                  aria-pressed={date === item.date}
                  onClick={() => setDate(item.date)}
                >
                  {dayFormat.format(new Date(`${item.date}T00:00:00Z`))}
                </button>
              ))}
            </div>

            {day && (
              <div className="social-day-metrics">
                {metrics.map(metric => (
                  <div key={metric.key} style={{ '--social-metric-color': metric.color } as CSSProperties}>
                    <metric.icon size={17} aria-hidden="true"/>
                    <span>{metric.label}</span>
                    <strong>{day[metric.key] == null ? '—' : number.format(day[metric.key]!)} <small>{metric.unit}</small></strong>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="social-section-heading"><h3>Recent workouts</h3><span>Last 30 days</span></div>

          <WorkoutList
            workouts={overview.workouts}
            checkIns={overview.check_ins}
            token={token}/>
        </>
      )}
    </section>
  )
}

export function FriendsSocial({ token, username, friends, incoming, outgoing, busy, onAdd, onRespond }: Props) {
  const [tab, setTab] = useState<'Activity' | 'Manage friends'>('Activity')
  const [feed, setFeed] = useState<Feed | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const root = useRef<HTMLElement>(null)

  const load = useCallback(async (shareActivity?: boolean) => {
    const id = ++requestId.current
    setLoading(true)
    setError('')

    try {
      const result = await apiRequest<Feed>('/friends/activity/', token, shareActivity === undefined ? {} : {
        method: 'PATCH', body: JSON.stringify({ share_activity: shareActivity }),
      })

      if (id === requestId.current) setFeed(result)
    } catch (caught) {
      if (id === requestId.current) setError(caught instanceof Error ? caught.message : 'Could not load friend activity.')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [token])

  useEffect(() => { void load() }, [load, friends])
  useEffect(() => {
    if (root.current?.parentElement) root.current.parentElement.scrollTop = 0
  }, [tab, selected])

  async function removeCheckin(id: number) {
    try {
      await apiRequest(`/check-ins/${id}/`, token, { method: 'DELETE' })
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove your check-in.')
    }
  }

  return (
    <section
      ref={root}
      className="friends-social"
      aria-label="Friends social activity"
    >
      <div className="social-navigation">
        <Segmented<'Activity' | 'Manage friends'>
          options={['Activity', { label: incoming.length ? `Manage friends (${incoming.length})` : 'Manage friends', value: 'Manage friends' }]}
          value={tab}
          onChange={value => { setSelected(null); setTab(value) }}/>

        {tab === 'Activity' && !selected && (
          <Button
            type="text"
            aria-label="Refresh friend activity"
            icon={<RefreshCw size={17}/>}
            disabled={loading}
            onClick={() => load()}/>
        )}
      </div>

      {tab === 'Manage friends' ? (
        <FriendsPanel
          friends={friends}
          incoming={incoming}
          outgoing={outgoing}
          busy={busy}
          onAdd={onAdd}
          onRespond={onRespond}/>
      ) : selected ? (
        <FriendOverview
          key={selected}
          token={token}
          username={selected}
          onBack={() => setSelected(null)}/>
      ) : (
        <>
          {error && <StatusMessage kind="error">{error}</StatusMessage>}

          <div className="social-sharing">
            <div><strong>Share my overview and workouts</strong><p>Allow accepted friends to see daily health totals, weekly goals and logged workouts.</p></div>

            <Switch
              aria-label="Share my overview and workouts"
              checked={feed?.share_activity ?? false}
              loading={loading}
              disabled={!feed || loading}
              onChange={value => load(value)}/>
          </div>

          <div className="social-layout social-feed-focused">
            <aside className="social-friends">
              <h3>Friends <span>{friends.length}</span></h3>

              {friends.length ? (
                <div className="social-friend-list">
                  {friends.map(friend => {
                    const sharing = feed?.friends.find(item => item.username === friend.username)?.sharing
                    return (
                      <button
                        type="button"
                        className="social-friend-link"
                        key={friend.username}
                        onClick={() => setSelected(friend.username)}
                      >
                        <Avatar size={38}>{initials(friend.username)}</Avatar>
                        <span><strong>{friend.username}</strong><small>{sharing === undefined ? 'View profile' : sharing ? 'Sharing activity' : 'Activity private'}</small></span>
                        <ChevronRight size={16} aria-hidden="true"/>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="social-no-friends">
                  <UsersRound size={26}/>
                  <p>Add friends to see their activity.</p>
                  <Button onClick={() => setTab('Manage friends')}>Add friends</Button>
                </div>
              )}
            </aside>

            <div className="social-feed">
              <div className="social-section-heading"><h3>Activity feed</h3><span>Last 30 days</span></div>

              {!feed && loading ? <Skeleton active paragraph={{ rows: 5 }}/> : (
                <WorkoutList
                  workouts={feed?.workouts ?? []}
                  checkIns={feed?.check_ins}
                  token={token}
                  username={username}
                  onOpenFriend={setSelected}
                  onRemove={removeCheckin}/>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
