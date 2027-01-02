import { Trophy } from 'lucide-react'
import type { CSSProperties } from 'react'
import { metrics, progress, score } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, MetricTotals } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import '@/features/workspace/components/CompetitionPanel/CompetitionPanel.css'

type Props = {
  person: MetricTotals
  goals: Goals
  small?: boolean
}

export function ActivityRings({ person, goals, small = false }: Props) {
  return (
    <div
      className={`competition-rings ${small ? 'competition-rings-small' : ''}`}
      aria-label={`Overall goal progress: ${score(person, goals)} percent`}
    >
      {metrics.map((metric, index) => (
        <div
          key={metric.key}
          className="competition-nested-ring"
          style={{
            '--ring-color': metric.bright,
            '--ring-percent': `${progress(person[metric.key], goals[metric.goal])}%`,
            '--ring-inset': `${index * 8.5}%`,
          } as CSSProperties}/>
      ))}

      {small && <div className="competition-rings-score"><Trophy size={12} aria-hidden="true"/></div>}
    </div>
  )
}
