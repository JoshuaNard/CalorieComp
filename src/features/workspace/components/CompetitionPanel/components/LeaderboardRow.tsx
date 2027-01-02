import { ChevronRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { sharedAny } from '@/features/workspace/components/Competitors/competitorDisplay'
import { metricShared, metrics, number, progress } from '../competitionGoals'
import type { Goals, Metric, Participant } from '../competitionGoals'

type Props = {
  person: Participant
  rank: number
  /** Their total for the metric, or overall score. Null without data. */
  value: number | null
  /** Left out when ranking by overall score. */
  metric?: Metric
  goals: Goals
  onOpen: (username: string) => void
}

export function LeaderboardRow({ person, rank, value, metric, goals, onOpen }: Props) {
  const shared = metric ? metricShared(person, metric.key) : sharedAny(person)
  const percent = metric ? progress(value, goals[metric.goal]) : value ?? 0
  const week = person.is_you ? 'your' : `${person.username}'s`

  const detail = () => {
    if (!shared) return 'Sharing is off'
    if (value == null) return 'No synced data'
    if (metric) return `${Math.floor(percent)}% of goal`
    return `${metrics.filter(item => (person[item.key] ?? 0) >= goals[item.goal]).length} goals reached`
  }

  const result = () => {
    if (value == null) return '—'
    return metric ? `${number.format(value)} ${metric.unit}` : `${value}%`
  }

  return (
    <button
      type="button"
      className={`competition-row ${person.is_you ? 'competition-row-you' : ''}`}
      title={`View ${week} week`}
      onClick={() => onOpen(person.username)}
    >
      <span className="competition-rank">{value == null ? '–' : rank}</span>

      <ActivityRings
        person={person}
        goals={goals}
        small/>

      <div className="competition-person">
        <strong>{person.username} {person.is_you && <span>You</span>}</strong>
        <small>{detail()}</small>
      </div>

      <div className="competition-row-result">
        <strong>{result()}</strong>

        {value != null && (
          <div className="competition-meter" style={{ '--meter-color': metric?.color ?? '#7657c0' } as CSSProperties}>
            <i style={{ width: `${percent}%` }}/>
          </div>
        )}
      </div>

      <ChevronRight
        className="competition-row-open"
        size={15}
        aria-hidden="true"/>
    </button>
  )
}
