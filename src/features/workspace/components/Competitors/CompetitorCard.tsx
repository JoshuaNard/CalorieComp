import { Avatar } from 'antd'
import { Camera, ChevronRight, Lock } from 'lucide-react'
import type { CSSProperties } from 'react'
import { compact, hasData, metricShared, metrics, overallRank, score } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Metric, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { gapClass, gapLabel, initial, scoreGap, sharedAny } from './competitorDisplay'

type Props = {
  person: Participant
  participants: Participant[]
  goals: Goals
  onOpen: (username: string) => void
}

export function CompetitorCard({ person, participants, goals, onOpen }: Props) {
  const you = participants.find(item => item.is_you)
  const rank = overallRank(person, participants, goals)
  const gap = scoreGap(person, you, goals)
  const rankLabel = rank == null ? 'Unranked' : `#${rank} overall`
  const points = hasData(person) ? score(person, goals) : '—'

  const metricValue = (metric: Metric) => {
    if (!metricShared(person, metric.key)) return <Lock size={11} aria-label="Not shared"/>
    const value = person[metric.key]
    return value == null ? '—' : compact.format(value)
  }

  return (
    <button
      type="button"
      className="competition-competitor"
      onClick={() => onOpen(person.username)}
      aria-label={`Open ${person.username}'s competition details`}
    >
      <div className="competition-competitor-top">
        <Avatar size={34}>{initial(person.username)}</Avatar>

        <div>
          <strong>{person.username}</strong>
          <small>{`${rankLabel} · ${points} pts`}</small>
        </div>

        <ChevronRight size={16} aria-hidden="true"/>
      </div>

      <div className="competition-competitor-body">
        <ActivityRings
          person={person}
          goals={goals}
          small/>

        <dl>
          {metrics.map(metric => (
            <div key={metric.key} style={{ '--metric-color': metric.color } as CSSProperties}>
              <dt>
                <metric.icon size={12} aria-hidden="true"/>
                {metric.name}
              </dt>

              <dd>{metricValue(metric)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="competition-competitor-foot">
        <span className={gapClass(gap)}>
          {sharedAny(person) ? gapLabel(gap) ?? 'No synced data yet' : 'Sharing is off'}
        </span>

        <span><Camera size={12} aria-hidden="true"/> {person.check_ins ?? 0}</span>
      </div>
    </button>
  )
}
