import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'

/** The server allows resuming only this soon after a workout ended. */
const RESUME_WINDOW_MS = 4 * 60 * 60 * 1000

export const canResume = (workout: Workout, now: number) =>
  workout.ended_at !== null && now - Date.parse(workout.ended_at) < RESUME_WINDOW_MS

const two = (value: number) => String(value).padStart(2, '0')

/** Time worked out so far, or in total once ended, without pauses: "4:05", "1:02:09". */
export function elapsedLabel(workout: Workout, now: number) {
  const until = workout.ended_at ?? workout.paused_at
  const seconds = Math.max(0, Math.floor(((until ? Date.parse(until) : now) - Date.parse(workout.started_at)) / 1000 - workout.paused_seconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`
}

/** A time as a date-and-time field shows it, in the device's time zone. */
export function toField(value: string) {
  const date = new Date(value)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}
