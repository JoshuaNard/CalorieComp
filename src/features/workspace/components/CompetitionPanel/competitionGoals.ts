import { Dumbbell, Flame, Footprints, Moon, Route } from 'lucide-react'

export const metrics = [
  { key: 'calories', goal: 'calorie_goal', name: 'Move', label: 'Active calories', unit: 'kcal', color: '#e84d72', bright: '#ff6589', max: 100000, icon: Flame },
  { key: 'workouts', goal: 'workout_goal', name: 'Train', label: 'Workout minutes', unit: 'min', color: '#218457', bright: '#91df80', max: 10080, icon: Dumbbell },
  { key: 'sleep', goal: 'sleep_goal', name: 'Rest', label: 'Sleep', unit: 'hr', color: '#7657c0', bright: '#b69aff', max: 168, icon: Moon },
  { key: 'steps', goal: 'step_goal', name: 'Steps', label: 'Steps', unit: 'steps', color: '#087d9f', bright: '#55c8ee', max: 1000000, icon: Footprints },
  { key: 'distance', goal: 'distance_goal', name: 'Distance', label: 'Distance', unit: 'km', color: '#a66a12', bright: '#f7c66a', max: 1000, icon: Route },
] as const
export type Metric = typeof metrics[number]
export type MetricKey = Metric['key']
/** A single metric, or the score across all of them. */
export type MetricChoice = MetricKey | 'overall'
export type GoalKey = Metric['goal']
export type Goals = Record<GoalKey, number>
export type MetricTotals = Record<MetricKey, number | null>

export const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const dates = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const dateLabel = (value: string) => dates.format(new Date(`${value}T00:00:00Z`))
export const progress = (value: number | null, goal: number) => Math.min(100, Math.max(0, (value ?? 0) / goal * 100))
export const hasData = (person: MetricTotals) => metrics.some(metric => person[metric.key] != null)
export const score = (person: MetricTotals, goals: Goals) =>
  Math.floor(metrics.reduce((sum, metric) => sum + progress(person[metric.key], goals[metric.goal]), 0) / metrics.length)

export type DayTotals = MetricTotals & { date: string }
export type Participant = MetricTotals & {
  username: string
  is_you: boolean
  sharing: boolean
  share_extended_progress: boolean
  check_ins?: number
  days?: DayTotals[]
}

export const viewSections = [
  { key: 'summary', label: 'Weekly summary', description: 'Your rings, rank and goals reached' },
  { key: 'competitors', label: 'Competitors', description: 'A card for each friend with all of their totals' },
  { key: 'feed', label: 'Workout feed', description: 'Swipe through workout photos and their results' },
  { key: 'highlights', label: 'Highlights', description: 'Goal leaders, your best day and check-ins' },
  { key: 'goals', label: 'Your goals', description: 'Progress toward each weekly target' },
  { key: 'daily', label: 'Daily pace', description: 'Day-by-day totals for every competitor' },
  { key: 'leaderboard', label: 'Leaderboard', description: 'Rankings overall or by goal' },
] as const
export type SectionKey = typeof viewSections[number]['key']
export type CompetitionView = {
  sections: SectionKey[]
  feed_scope: 'friends' | 'competitors'
  metric: MetricChoice
}
/** Drop section keys this client doesn't know, e.g. when the API is newer than the loaded frontend. */
export const knownSections = (sections: readonly string[]) =>
  sections.filter((key): key is SectionKey => viewSections.some(section => section.key === key))
export const defaultView: CompetitionView = {
  sections: viewSections.map(section => section.key), feed_scope: 'friends', metric: 'overall',
}

/** Whether a participant's value for a metric is visible to the signed-in user. */
export const metricShared = (person: Participant, key: MetricKey) =>
  person.is_you || (key === 'steps' ? person.sharing : person.share_extended_progress)
export const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
export const weekdayLabel = (value: string) => weekday.format(new Date(`${value}T00:00:00Z`))

/** Overall place among competitors with data, or null when the person has no shared data. */
export function overallRank(person: Participant, participants: Participant[], goals: Goals) {
  if (!hasData(person)) return null
  const own = score(person, goals)
  return 1 + participants.filter(other => hasData(other) && score(other, goals) > own).length
}
