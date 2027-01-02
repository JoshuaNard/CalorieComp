export type WorkoutResults = {
  minutes: number | null
  calories: number | null
  distance: number | null
}

/** A workout begun in the app. It is in progress until it has an end time. */
export type Workout = {
  id: number
  type: string
  started_at: string
  ended_at: string | null
  ended_by: 'user' | 'heart_rate' | null
  paused_at: string | null
  /** Total length of finished pauses. */
  paused_seconds: number
  stats: WorkoutStats | null
}

/** The latest numbers from the watch since the workout began; null where it has sent nothing. */
export type WorkoutStats = {
  steps: number | null
  calories: number | null
  distance: number | null
  heart_rate: { latest: number; latest_at: string; average: number; max: number } | null
  updated_at: string
}

export type CheckIn = {
  id: number
  username: string
  started_at: string
  posted_at: string | null
  /** When the workout photo was taken; falls back to the posting time. */
  captured_at?: string | null
  date: string
  type: string
  linked_workout?: boolean
  results?: WorkoutResults | null
  results_shared?: boolean
  /** Synced results include numbers from Google Health or Oura; manual ones were timed in the app or entered. */
  results_source?: 'synced' | 'manual' | null
  caption?: string
}

/** A synced workout from the last two days that can be attached to a check-in. */
export type RecentWorkout = WorkoutResults & {
  key: string
  started_at: string
  type: string
}
