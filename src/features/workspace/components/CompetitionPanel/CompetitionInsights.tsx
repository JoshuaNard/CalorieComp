import { Camera, Crown, Dumbbell, Medal, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { compact, dateLabel, hasData, metricShared, metrics, number, score, weekdayLabel } from './competitionGoals'
import type { Goals, MetricKey, Participant } from './competitionGoals'

type Props = { participants: Participant[]; goals: Goals; selected: MetricKey | 'overall'; onOpen?: (username: string) => void }

export function Highlights({ participants, goals, selected }: Props) {
  const you = participants.find(person => person.is_you)
  if (!you) return null
  const metric = metrics.find(item => item.key === selected) ?? metrics.find(item => item.key === 'steps')!
  const yourScore = hasData(you) ? score(you, goals) : 0

  const ahead = participants.filter(person => !person.is_you && hasData(person) && score(person, goals) > yourScore)
    .map(person => score(person, goals))

  const gap = ahead.length ? Math.min(...ahead) - yourScore : 0

  const best = (you.days ?? []).filter(day => day[metric.key] != null)
    .sort((a, b) => (b[metric.key] ?? 0) - (a[metric.key] ?? 0))[0]

  const workoutDays = (you.days ?? []).filter(day => (day.workouts ?? 0) > 0).length

  const tiles = [
    { icon: Crown, label: 'Overall standing', value: ahead.length ? `${gap} pts` : participants.length > 1 ? 'Leading' : '—',
      detail: ahead.length ? `behind #${ahead.length}` : participants.length > 1 ? 'Nobody is ahead of you' : 'Add competitors' },
    { icon: TrendingUp, label: `Best ${metric.label.toLowerCase()} day`, value: best ? compact.format(best[metric.key]!) : '—',
      detail: best ? `${metric.unit} · ${weekdayLabel(best.date)} ${dateLabel(best.date)}` : 'No synced days yet' },
    { icon: Dumbbell, label: 'Workout days', value: `${workoutDays}/7`, detail: 'Days with recorded training' },
    { icon: Camera, label: 'Check-ins posted', value: String(you.check_ins ?? 0), detail: 'Photo posts this week' },
  ]

  return (
    <section className="competition-highlights" aria-labelledby="competition-highlights-title">
      <div className="competition-section-heading"><h2 id="competition-highlights-title">Highlights</h2></div>

      <div className="competition-highlight-tiles">
        {tiles.map(tile => (
          <div className="competition-highlight" key={tile.label}>
            <tile.icon size={16} aria-hidden="true"/>
            <span>{tile.label}</span>
            <strong>{tile.value}</strong>
            <small>{tile.detail}</small>
          </div>
        ))}
      </div>

      <div className="competition-leaders" aria-label="Goal leaders">
        {metrics.map(item => {
          const leader = participants.filter(person => person[item.key] != null && metricShared(person, item.key))
            .sort((a, b) => (b[item.key] ?? 0) - (a[item.key] ?? 0))[0]

          return (
            <div
              key={item.key}
              className="competition-leader"
              style={{ '--metric-color': item.color } as CSSProperties}
            >
              <item.icon size={15} aria-hidden="true"/>
              <span>{item.name}</span>
              <strong>{leader ? leader.is_you ? 'You' : leader.username : '—'}</strong>
              <small>{leader ? `${number.format(leader[item.key]!)} ${item.unit}` : 'No data'}</small>

              {leader?.is_you && participants.length > 1 && (
                <Medal
                  size={14}
                  className="competition-leader-medal"
                  aria-label="You lead this goal"/>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function DailyPace({ participants, goals, selected, onOpen }: Props) {
  const [metricKey, setMetricKey] = useState<MetricKey>(selected === 'overall' ? 'steps' : selected)
  const metric = metrics.find(item => item.key === metricKey)!
  const dates = participants.find(person => person.days?.length)?.days?.map(day => day.date) ?? []
  const target = goals[metric.goal] / 7
  return (
    <section className="competition-board competition-daily" aria-labelledby="competition-daily-title">
      <div className="competition-board-heading">
        <div><h2 id="competition-daily-title">Daily pace</h2><p>Each day compared with a daily share of the weekly goal ({compact.format(target)} {metric.unit})</p></div>
      </div>

      <div
        className="competition-filters"
        role="group"
        aria-label="Daily pace metric"
      >
        {metrics.map(item => (
          <button
            key={item.key}
            type="button"
            aria-pressed={metricKey === item.key}
            onClick={() => setMetricKey(item.key)}
          >
            {item.name}
          </button>
        ))}
      </div>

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

          {participants.map(person => {
            const shared = metricShared(person, metric.key)
            return (
              <div
                className={`competition-pace-row ${person.is_you ? 'competition-pace-you' : ''}`}
                role="row"
                key={person.username}
              >
                <span role="rowheader" className="competition-pace-name">
                  {onOpen
                    ? <button type="button" onClick={() => onOpen(person.username)}>{person.is_you ? 'You' : person.username}</button>
                    : person.is_you ? 'You' : person.username}
                </span>

                {dates.map(date => {
                  const value = shared ? person.days?.find(day => day.date === date)?.[metric.key] ?? null : null
                  const fill = value == null ? 0 : Math.min(1, value / target)
                  return (
                    <span
                      role="cell"
                      key={date}
                      className={`competition-pace-cell ${value == null ? 'competition-pace-empty' : ''} ${fill > 0.55 ? 'competition-pace-strong' : ''}`}
                      style={{ '--fill': `${Math.round(fill * 100)}%` } as CSSProperties}
                      title={value == null ? (shared ? 'No data' : 'Not shared') : `${number.format(value)} ${metric.unit}`}
                    >
                      {value == null ? '–' : compact.format(value)}
                    </span>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
