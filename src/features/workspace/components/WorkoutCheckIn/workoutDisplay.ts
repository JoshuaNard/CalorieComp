import { Activity, Bike, Dumbbell, Footprints, Mountain, Waves } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { WorkoutResults } from './types'

export const WORKOUT_TYPES = [
  { value: 'WORKOUT', label: 'Workout' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'WALKING', label: 'Walking' },
  { value: 'BIKING', label: 'Cycling' },
  { value: 'STRENGTH_TRAINING', label: 'Strength training' },
  { value: 'AEROBIC_WORKOUT', label: 'Aerobic workout' },
  { value: 'HIKING', label: 'Hiking' },
  { value: 'SWIMMING', label: 'Swimming' },
  { value: 'WEIGHTLIFTING', label: 'Weightlifting' },
  { value: 'BASKETBALL', label: 'Basketball' },
  { value: 'SOCCER', label: 'Soccer' },
  { value: 'TENNIS', label: 'Tennis' },
  { value: 'VOLLEYBALL', label: 'Volleyball' },
  { value: 'GOLF', label: 'Golf' },
  { value: 'YOGA', label: 'Yoga' },
  { value: 'PILATES', label: 'Pilates' },
  { value: 'HIIT', label: 'HIIT' },
  { value: 'DANCING', label: 'Dancing' },
  { value: 'ROWING', label: 'Rowing' },
  { value: 'ELLIPTICAL', label: 'Elliptical' },
  { value: 'STAIRCLIMBER', label: 'Stair climber' },
  { value: 'BOXING', label: 'Boxing' },
  { value: 'MARTIAL_ARTS', label: 'Martial arts' },
]

export function workoutName(type: string) {
  const known = WORKOUT_TYPES.find(item => item.value === type)
  if (known) return known.label
  if (!type || type.endsWith('UNSPECIFIED')) return 'Workout'
  const label = type.replaceAll('_', ' ').toLowerCase()
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function workoutIcon(type: string): LucideIcon {
  if (/BIK|CYCL/.test(type)) return Bike
  if (/HIK/.test(type)) return Mountain
  if (/SWIM/.test(type)) return Waves
  if (/RUN|WALK/.test(type)) return Footprints
  if (/STRENGTH|WEIGHT/.test(type)) return Dumbbell
  return Activity
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const weekDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const fullDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** When a workout happened, in the viewer's time zone: "Today · 6:42 PM", "Mon, Dec 21 · 7:05 AM". */
export function workoutTimeLabel(value: string, now = new Date()) {
  const date = new Date(value)
  const days = Math.round((dayStart(now) - dayStart(date)) / 86400000)

  const day = days === 0 ? 'Today' : days === 1 ? 'Yesterday'
    : days < 180 ? weekDay.format(date) : fullDate.format(date)

  return `${day} · ${clock.format(date)}`
}

/** How long ago something happened: "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(value: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(value)) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return relativeTime.format(-minutes, 'minute')
  if (minutes < 60 * 24) return relativeTime.format(-Math.round(minutes / 60), 'hour')
  if (minutes < 60 * 24 * 7) return relativeTime.format(-Math.round(minutes / 1440), 'day')
  return weekDay.format(new Date(value))
}

/** The best known time for a check-in: when its photo was taken, else when it was posted. */
export const checkinTime = (checkin: { captured_at?: string | null; posted_at: string | null; started_at: string }) =>
  checkin.captured_at ?? checkin.posted_at ?? checkin.started_at

const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function workoutSummary(results: WorkoutResults) {
  return [
    results.minutes != null && `${decimal.format(results.minutes)} min`,
    results.calories != null && `${decimal.format(results.calories)} kcal`,
    results.distance != null && `${decimal.format(results.distance)} km`,
  ].filter(Boolean).join(' · ')
}
