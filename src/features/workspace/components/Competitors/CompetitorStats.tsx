import { Camera } from 'lucide-react'
import type { CSSProperties } from 'react'
import { metricShared, metrics, number, progress } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

type Props = {
  person: Participant
  goals: Goals
}

export function CompetitorStats({ person, goals }: Props) {
  return (
    <div className="competitor-stats">
      {metrics.map(metric => {
        const shared = metricShared(person, metric.key)
        const value = shared ? person[metric.key] : null
        return (
          <div key={metric.key} style={{ '--metric-color': metric.color } as CSSProperties}>
            <metric.icon size={15} aria-hidden="true"/>
            <span>{metric.label}</span>

            <strong>
              {value == null ? (shared ? '—' : 'Private') : number.format(value)}
              {value != null && <small> {metric.unit}</small>}
            </strong>

            <small>{value == null ? ' ' : `${Math.floor(progress(value, goals[metric.goal]))}% of goal`}</small>
          </div>
        )
      })}

      <div>
        <Camera size={15} aria-hidden="true"/>
        <span>Check-ins</span>
        <strong>{person.check_ins ?? 0}</strong>
        <small>Photo posts this week</small>
      </div>
    </div>
  )
}
