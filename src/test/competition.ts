import type { DayTotals, Goals, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

export const goals: Goals = { calorie_goal: 700, workout_goal: 70, sleep_goal: 70, step_goal: 700, distance_goal: 70 }

const noTotals = { calories: null, workouts: null, sleep: null, steps: null, distance: null }

export function day(date: string, totals: Partial<DayTotals> = {}): DayTotals {
  return { ...noTotals, ...totals, date }
}

/** A competitor who shares everything and has no data, unless told otherwise. */
export function participant(username: string, details: Partial<Participant> = {}): Participant {
  return { ...noTotals, username, is_you: false, sharing: true, share_extended_progress: true, ...details }
}

export const fullMarks = { calories: 700, workouts: 70, sleep: 70, steps: 700, distance: 70 }
