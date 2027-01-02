import { metrics } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { MetricKey } from '@/features/workspace/components/CompetitionPanel/competitionGoals'

type Props = {
  label: string
  selected: MetricKey
  onSelect: (metric: MetricKey) => void
}

export function MetricFilters({ label, selected, onSelect }: Props) {
  return (
    <div
      className="competition-filters"
      role="group"
      aria-label={label}
    >
      {metrics.map(metric => (
        <button
          key={metric.key}
          type="button"
          aria-pressed={selected === metric.key}
          onClick={() => onSelect(metric.key)}
        >
          {metric.name}
        </button>
      ))}
    </div>
  )
}
