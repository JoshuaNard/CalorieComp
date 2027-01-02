import { Button } from 'antd'
import { ArrowUpRight } from 'lucide-react'
import { metrics } from '../competitionGoals'
import type { Goals, MetricChoice, Participant } from '../competitionGoals'
import { GoalCard } from './GoalCard'

type Props = {
  you?: Participant
  goals: Goals
  selected: MetricChoice
  disabled?: boolean
  onSelect: (metric: MetricChoice) => void
  onEdit: () => void
}

export function YourGoals({ you, goals, selected, disabled, onSelect, onEdit }: Props) {
  return (
    <>
      <div className="competition-section-heading">
        <h2>Your goals</h2>

        <Button
          type="text"
          icon={<ArrowUpRight size={15}/>}
          disabled={disabled}
          onClick={onEdit}
        >
          Edit targets
        </Button>
      </div>

      <div className="competition-goals">
        {metrics.map(metric => (
          <GoalCard
            key={metric.key}
            metric={metric}
            value={you?.[metric.key] ?? null}
            goal={goals[metric.goal]}
            selected={selected === metric.key}
            onSelect={() => onSelect(metric.key)}/>
        ))}
      </div>
    </>
  )
}
