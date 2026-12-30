export type Workout = {
  id: number
  type: string
  started_at: string
  ended_at: string | null
  ended_by: 'user' | 'heart_rate' | null
}

/** The server allows resuming only this soon after a workout ended. */
const RESUME_WINDOW_MS = 4 * 60 * 60 * 1000

const two = (value: number) => String(value).padStart(2, '0')

/** Running time for the timer: "4:05", "1:02:09". */
export function elapsedLabel(startedAt: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`
}

/** Length of a finished workout: "45 min", "1 h 5 min". */
export function lengthLabel(startedAt: string, endedAt: string) {
  const minutes = Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000)
  if (minutes < 1) return 'Under a minute'
  if (minutes < 60) return `${minutes} min`
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`
}

export const canResume = (workout: Workout, now: number) =>
  workout.ended_at !== null && now - Date.parse(workout.ended_at) < RESUME_WINDOW_MS

/** A time as a date-and-time field shows it, in the device's time zone. */
export function toField(value: string) {
  const date = new Date(value)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}
