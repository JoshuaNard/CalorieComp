import { Trophy } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { metrics, progress, score } from './competitionGoals'
import type { Goals, MetricTotals } from './competitionGoals'
import './CompetitionPanel.css'

export function GoalRing({ percent, color, children }: { percent: number; color: string; children?: ReactNode }) {
  return (
    <div className="competition-ring" style={{ '--ring-color': color, '--ring-percent': `${percent}%` } as CSSProperties}>
      <div className="competition-ring-center">{children}</div>
    </div>
  )
}

export function ActivityRings({ person, goals, small = false }: { person: MetricTotals; goals: Goals; small?: boolean }) {
  return (
    <div className={`competition-rings ${small ? 'competition-rings-small' : ''}`} aria-label={`Overall goal progress: ${score(person, goals)} percent`}>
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
