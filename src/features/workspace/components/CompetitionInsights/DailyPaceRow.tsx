import type { CSSProperties } from 'react'
import { compact, metricShared, number } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Metric, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

type Props = {
  person: Participant
  metric: Metric
  dates: string[]
  /** A day's share of the weekly goal. */
  target: number
  onOpen?: (username: string) => void
}

export function DailyPaceRow({ person, metric, dates, target, onOpen }: Props) {
  const shared = metricShared(person, metric.key)
  const name = person.is_you ? 'You' : person.username

  return (
    <div className={`competition-pace-row ${person.is_you ? 'competition-pace-you' : ''}`} role="row">
      <span role="rowheader" className="competition-pace-name">
        {onOpen ? <button type="button" onClick={() => onOpen(person.username)}>{name}</button> : name}
      </span>

      {dates.map(date => {
        const value = shared ? person.days?.find(day => day.date === date)?.[metric.key] ?? null : null
        const fill = value == null ? 0 : Math.min(1, value / target)
        const missing = shared ? 'No data' : 'Not shared'
        return (
          <span
            role="cell"
            key={date}
            className={`competition-pace-cell ${value == null ? 'competition-pace-empty' : ''} ${fill > 0.55 ? 'competition-pace-strong' : ''}`}
            style={{ '--fill': `${Math.round(fill * 100)}%` } as CSSProperties}
            title={value == null ? missing : `${number.format(value)} ${metric.unit}`}
          >
            {value == null ? '–' : compact.format(value)}
          </span>
        )
      })}
    </div>
  )
}
