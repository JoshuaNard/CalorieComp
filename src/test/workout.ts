import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'

/** A workout in progress since 18:00 UTC. */
export const runningWorkout: Workout = {
  id: 1, type: 'RUNNING', started_at: '2026-03-10T18:00:00Z', ended_at: null, ended_by: null, paused_at: null, paused_seconds: 0, stats: null,
}
