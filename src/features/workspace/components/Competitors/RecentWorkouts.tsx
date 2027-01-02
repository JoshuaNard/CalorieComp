import { Skeleton } from 'antd'
import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import type { Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { RecentWorkoutRow } from './RecentWorkoutRow'
import type { FriendWorkout } from './types'

type Props = {
  token: string
  person: Participant
  since: string
}

type FriendActivity = { state: 'loading' } | { state: 'private' } | { state: 'ready'; workouts: FriendWorkout[] }

export function RecentWorkouts({ token, person, since }: Props) {
  const [activity, setActivity] = useState<FriendActivity>({ state: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    const path = `/friends/activity/${encodeURIComponent(person.username)}/`
    setActivity({ state: 'loading' })

    apiRequest<{ workouts: FriendWorkout[] }>(path, token, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        setActivity({ state: 'ready', workouts: result.workouts.filter(item => item.date >= since) })
      })
      .catch(() => {
        if (!controller.signal.aborted) setActivity({ state: 'private' })
      })

    return () => controller.abort()
  }, [token, person.username, since])

  return (
    <section className="competitor-detail-block" aria-label="Workouts this week">
      <h3>Workouts this week</h3>

      {activity.state === 'loading' && (
        <Skeleton
          active
          paragraph={{ rows: 2 }}
          title={false}/>
      )}

      {activity.state === 'private' && (
        <p className="competitor-note">
          <Lock size={13} aria-hidden="true"/>
          {` ${person.username} keeps their workout list private. Check-in photos still appear below.`}
        </p>
      )}

      {activity.state === 'ready' && activity.workouts.length === 0 && (
        <p className="competitor-note">No recorded workouts this week, apart from any photo check-ins below.</p>
      )}

      {activity.state === 'ready' && activity.workouts.length > 0 && (
        <ul className="competitor-workouts">
          {activity.workouts.map(workout => <RecentWorkoutRow key={workout.id} workout={workout}/>)}
        </ul>
      )}
    </section>
  )
}
