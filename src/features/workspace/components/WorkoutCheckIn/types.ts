export type WorkoutResults = {
  minutes: number | null
  calories: number | null
  distance: number | null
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
  /** Synced results come from Google Health; manual ones were entered when posting. */
  results_source?: 'synced' | 'manual' | null
  caption?: string
}

/** A synced workout from the last two days that can be attached to a check-in. */
export type RecentWorkout = WorkoutResults & {
  key: string
  started_at: string
  type: string
}
