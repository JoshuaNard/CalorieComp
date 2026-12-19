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
