import type { WorkoutResults } from '@/features/workspace/components/WorkoutCheckIn/types'

/** A recorded workout from a friend's activity. */
export type FriendWorkout = WorkoutResults & {
  id: string
  date: string
  type: string
  started_at?: string | null
}
