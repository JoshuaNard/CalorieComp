import { Check } from 'lucide-react'
import type { CSSProperties } from 'react'
import { GoalRing } from '@/features/workspace/components/GoalRings/GoalRing'
import { number, progress } from '../competitionGoals'
import type { Metric } from '../competitionGoals'

type Props = {
  metric: Metric
  value: number | null
  goal: number
  selected: boolean
  onSelect: () => void
}

export function GoalCard({ metric, value, goal, selected, onSelect }: Props) {
  const percent = progress(value, goal)

  return (
    <button
      type="button"
      className="competition-goal"
      aria-pressed={selected}
      style={{ '--metric-color': metric.color } as CSSProperties}
      onClick={onSelect}
    >
      <div className="competition-goal-top">
        <span>{metric.name}</span>
        <metric.icon size={17}/>
      </div>

      <GoalRing percent={percent} color={metric.color}>
        {percent >= 100 ? <Check size={21}/> : <strong>{value == null ? '—' : `${Math.floor(percent)}%`}</strong>}
      </GoalRing>

      <div className="competition-goal-value">{value == null ? '—' : number.format(value)} <span>{metric.unit}</span></div>
      <div className="competition-goal-target">{`Goal ${number.format(goal)} ${metric.unit}`}</div>
    </button>
  )
}
