import type { CompetitionView, Goals, Participant } from './competitionGoals'

/** What someone can change about their competition. */
export type Preferences = Goals & {
  friends: string[]
  share_progress: boolean
  share_extended_progress: boolean
}

export type Competition = Preferences & {
  start: string
  end: string
  participants: Participant[]
  view?: CompetitionView
}

export function preferencesOf(competition: Competition): Preferences {
  return {
    friends: competition.friends,
    step_goal: competition.step_goal,
    calorie_goal: competition.calorie_goal,
    workout_goal: competition.workout_goal,
    sleep_goal: competition.sleep_goal,
    distance_goal: competition.distance_goal,
    share_progress: competition.share_progress,
    share_extended_progress: competition.share_extended_progress,
  }
}
