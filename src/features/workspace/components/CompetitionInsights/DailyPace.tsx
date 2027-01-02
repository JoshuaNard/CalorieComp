import { useState } from 'react'
import type { CSSProperties } from 'react'
import { compact, metrics, weekdayLabel } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, MetricKey, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { MetricFilters } from '@/features/workspace/components/MetricFilters/MetricFilters'
import { DailyPaceRow } from './DailyPaceRow'

type Props = {
  participants: Participant[]
  goals: Goals
  selected: MetricKey | 'overall'
  onOpen?: (username: string) => void
}

export function DailyPace({ participants, goals, selected, onOpen }: Props) {
  const [metricKey, setMetricKey] = useState<MetricKey>(selected === 'overall' ? 'steps' : selected)
  const metric = metrics.find(item => item.key === metricKey)!
  const dates = participants.find(person => person.days?.length)?.days?.map(day => day.date) ?? []
  const target = goals[metric.goal] / 7

  return (
    <section className="competition-board competition-daily" aria-labelledby="competition-daily-title">
      <div className="competition-board-heading">
        <div>
          <h2 id="competition-daily-title">Daily pace</h2>
          <p>Each day compared with a daily share of the weekly goal ({compact.format(target)} {metric.unit})</p>
        </div>
      </div>

      <MetricFilters
        label="Daily pace metric"
        options={metrics}
        selected={metricKey}
        onSelect={setMetricKey}/>

      {dates.length === 0 ? <p className="competition-scoring-note">Daily totals appear after your health data syncs.</p> : (
        <div
          className="competition-pace"
          role="table"
          aria-label={`Daily ${metric.label.toLowerCase()}`}
          style={{ '--metric-color': metric.color, '--pace-days': dates.length } as CSSProperties}
        >
          <div className="competition-pace-row competition-pace-header" role="row">
            <span role="columnheader">Competitor</span>
            {dates.map(date => <span role="columnheader" key={date}>{weekdayLabel(date)}</span>)}
          </div>

          {participants.map(person => (
            <DailyPaceRow
              key={person.username}
              person={person}
              metric={metric}
              dates={dates}
              target={target}
              onOpen={onOpen}/>
          ))}
        </div>
      )}
    </section>
  )
}
