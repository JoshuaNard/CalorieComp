import type { CSSProperties } from 'react'
import { metricShared, metrics, number } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Metric, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

type Props = {
  person: Participant
  you: Participant
  goals: Goals
}

export function HeadToHead({ person, you, goals }: Props) {
  const resultLabel = (metric: Metric) => {
    if (!metricShared(person, metric.key)) return 'Not shared'
    const theirs = person[metric.key]
    const yours = you[metric.key]
    if (theirs == null || yours == null) return 'No data'
    if (theirs === yours) return 'Even'
    const leader = theirs > yours ? 'They lead by' : 'You lead by'
    return `${leader} ${number.format(Math.abs(theirs - yours))} ${metric.unit}`
  }

  return (
    <section className="competitor-detail-block" aria-label="Head-to-head">
      <h3>Head-to-head</h3>

      <div className="competitor-h2h-legend">
        <span><i className="competitor-them"/>{person.username}</span>
        <span><i className="competitor-you"/>You</span>
      </div>

      {metrics.map(metric => {
        const theirs = metricShared(person, metric.key) ? person[metric.key] : null
        const yours = you[metric.key]
        const scale = Math.max(goals[metric.goal], theirs ?? 0, yours ?? 0)
        return (
          <div
            className="competitor-h2h-row"
            key={metric.key}
            style={{ '--metric-color': metric.color } as CSSProperties}
          >
            <div className="competitor-h2h-label">
              <metric.icon size={15} aria-hidden="true"/>
              <span>{metric.label}</span>
              <small>{resultLabel(metric)}</small>
            </div>

            <div className="competitor-h2h-bars">
              <div>
                <i className="competitor-them" style={{ width: `${(theirs ?? 0) / scale * 100}%` }}/>
                <strong>{theirs == null ? '—' : number.format(theirs)}</strong>
              </div>

              <div>
                <i className="competitor-you" style={{ width: `${(yours ?? 0) / scale * 100}%` }}/>
                <strong>{yours == null ? '—' : number.format(yours)}</strong>
              </div>
            </div>
          </div>
        )
      })}
    </section>
  )
}
