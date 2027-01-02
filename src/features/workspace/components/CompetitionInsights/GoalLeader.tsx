import { Medal } from 'lucide-react'
import type { CSSProperties } from 'react'
import { metricShared, number } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Metric, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

type Props = {
  metric: Metric
  participants: Participant[]
}

export function GoalLeader({ metric, participants }: Props) {
  const [leader] = participants
    .filter(person => person[metric.key] != null && metricShared(person, metric.key))
    .sort((a, b) => (b[metric.key] ?? 0) - (a[metric.key] ?? 0))

  const name = leader?.is_you ? 'You' : leader?.username

  return (
    <div className="competition-leader" style={{ '--metric-color': metric.color } as CSSProperties}>
      <metric.icon size={15} aria-hidden="true"/>
      <span>{metric.name}</span>
      <strong>{name ?? '—'}</strong>
      <small>{leader ? `${number.format(leader[metric.key]!)} ${metric.unit}` : 'No data'}</small>

      {leader?.is_you && participants.length > 1 && (
        <Medal
          size={14}
          className="competition-leader-medal"
          aria-label="You lead this goal"/>
      )}
    </div>
  )
}
