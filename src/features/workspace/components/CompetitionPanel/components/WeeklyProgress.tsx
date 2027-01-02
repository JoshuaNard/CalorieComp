import { Trophy } from 'lucide-react'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { metrics, overallRank, progress } from '../competitionGoals'
import type { Goals, Metric, Participant } from '../competitionGoals'

type Props = {
  you: Participant
  participants: Participant[]
  goals: Goals
}

export function WeeklyProgress({ you, participants, goals }: Props) {
  const rank = overallRank(you, participants, goals)
  const reached = metrics.filter(metric => (you[metric.key] ?? 0) >= goals[metric.goal]).length

  const percentLabel = (metric: Metric) => {
    const value = you[metric.key]
    return value == null ? '—' : `${Math.floor(progress(value, goals[metric.goal]))}%`
  }

  return (
    <section className="competition-hero" aria-label="Your weekly progress">
      <div className="competition-hero-copy">
        <div className="competition-hero-label"><Trophy size={17}/> Your activity</div>
        <h2>Weekly progress</h2>
        <p>{reached === metrics.length ? 'You reached every goal this week.' : `${reached} of ${metrics.length} weekly goals reached`}</p>

        <div className="competition-hero-stats">
          <div><strong>{rank == null ? '—' : `#${rank}`}</strong><span>Overall rank</span></div>
          <div><strong>{participants.length}</strong><span>Competitors</span></div>
          <div><strong>{you.check_ins ?? 0}</strong><span>Check-ins</span></div>
        </div>
      </div>

      <ActivityRings person={you} goals={goals}/>

      <div className="competition-hero-legend">
        {metrics.map(metric => (
          <div key={metric.key}>
            <i style={{ background: metric.bright }}/>
            <span>{metric.name}</span>
            <strong>{percentLabel(metric)}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}
