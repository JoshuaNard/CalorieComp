import { dateLabel, weekdayLabel } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { workoutIcon, workoutName, workoutSummary, workoutTimeLabel } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import type { FriendWorkout } from './types'

export function RecentWorkoutRow({ workout }: { workout: FriendWorkout }) {
  const Icon = workoutIcon(workout.type)

  const time = workout.started_at
    ? workoutTimeLabel(workout.started_at)
    : `${weekdayLabel(workout.date)} ${dateLabel(workout.date)}`

  return (
    <li>
      <span className="workout-feed-icon"><Icon size={16} aria-hidden="true"/></span>

      <div>
        <strong>{workoutName(workout.type)}</strong>
        <small>{workoutSummary(workout) || 'No results recorded'}</small>
      </div>

      <time dateTime={workout.started_at || workout.date}>{time}</time>
    </li>
  )
}
