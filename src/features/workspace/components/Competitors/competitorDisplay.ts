import { hasData, metricShared, metrics, score } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

export const initial = (username: string) => username.slice(0, 1).toUpperCase()
export const sharedAny = (person: Participant) => metrics.some(metric => metricShared(person, metric.key))

/** How many points ahead of you someone is, or null when there is nothing to compare. */
export function scoreGap(person: Participant, you: Participant | undefined, goals: Goals) {
  if (!you || person.is_you || !hasData(person)) return null
  return score(person, goals) - (hasData(you) ? score(you, goals) : 0)
}

export function gapLabel(gap: number | null) {
  if (gap == null) return null
  if (gap === 0) return 'Tied with you'
  return gap > 0 ? `${gap} pts ahead of you` : `${-gap} pts behind you`
}

export function gapClass(gap: number | null) {
  if (gap == null) return ''
  return gap > 0 ? 'competition-gap-ahead' : 'competition-gap-behind'
}
