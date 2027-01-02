import { Lock } from 'lucide-react'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { compact, dateLabel, metricShared, metrics, number, weekdayLabel } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { DayTotals, Goals, MetricKey, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { MetricFilters } from '@/features/workspace/components/MetricFilters/MetricFilters'

type Props = {
  person: Participant
  you?: Participant
  goals: Goals
}

/** Starts on steps, or on the first metric the person shares. */
function firstShared(person: Participant): MetricKey {
  if (metricShared(person, 'steps')) return 'steps'
  return metrics.find(metric => metricShared(person, metric.key))?.key ?? 'steps'
}

export function DailyComparison({ person, you, goals }: Props) {
  const [metricKey, setMetricKey] = useState(() => firstShared(person))
  const metric = metrics.find(item => item.key === metricKey)!
  const shared = metricShared(person, metric.key)
  const compareYou = you && !person.is_you ? you : undefined
  const days = person.days ?? []
  const target = goals[metric.goal] / 7
  const totals = [...days, ...(compareYou?.days ?? [])].map(day => day[metric.key] ?? 0)
  const peak = Math.max(target, ...totals)

  const yourTotal = (day: DayTotals) => compareYou?.days?.find(item => item.date === day.date)?.[metric.key] ?? null

  const dayTitle = (day: DayTotals) => {
    const theirs = day[metric.key]
    const yours = yourTotal(day)
    const theirLabel = theirs == null ? 'no data' : `${number.format(theirs)} ${metric.unit}`
    const yourLabel = compareYou ? ` · you ${yours == null ? 'no data' : number.format(yours)}` : ''
    return `${weekdayLabel(day.date)} ${dateLabel(day.date)}: ${theirLabel}${yourLabel}`
  }

  return (
    <section className="competitor-detail-block" aria-label="Daily comparison">
      <h3>Day by day</h3>

      <MetricFilters
        label="Daily comparison metric"
        options={metrics}
        selected={metricKey}
        onSelect={setMetricKey}/>

      {!shared ? (
        <p className="competitor-note">
          <Lock size={13} aria-hidden="true"/>
          {` ${person.username} isn't sharing ${metric.label.toLowerCase()}.`}
        </p>
      ) : (
        <div className="competitor-days" style={{ '--metric-color': metric.color, '--target': `${target / peak * 100}%` } as CSSProperties}>
          {days.map(day => {
            const theirs = day[metric.key]
            return (
              <div
                className="competitor-day"
                key={day.date}
                title={dayTitle(day)}
              >
                <div className="competitor-day-bars">
                  <i className="competitor-them" style={{ height: `${(theirs ?? 0) / peak * 100}%` }}/>
                  {compareYou && <i className="competitor-you" style={{ height: `${(yourTotal(day) ?? 0) / peak * 100}%` }}/>}
                </div>

                <strong>{theirs == null ? '–' : compact.format(theirs)}</strong>
                <span>{weekdayLabel(day.date)}</span>
              </div>
            )
          })}
        </div>
      )}

      {shared && <p className="competitor-note">Dashed line: daily share of the weekly goal ({compact.format(target)} {metric.unit}).</p>}
    </section>
  )
}
