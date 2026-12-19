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
  date: string
  type: string
  linked_workout?: boolean
  results?: WorkoutResults | null
  results_shared?: boolean
}
