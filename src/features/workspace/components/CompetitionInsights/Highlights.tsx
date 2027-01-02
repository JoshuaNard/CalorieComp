import { Camera, Crown, Dumbbell, TrendingUp } from 'lucide-react'
import { compact, dateLabel, hasData, metrics, score, weekdayLabel } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, MetricKey, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { GoalLeader } from './GoalLeader'

type Props = {
  participants: Participant[]
  goals: Goals
  selected: MetricKey | 'overall'
}

/** Your distance from whoever is next above you. */
function standing(you: Participant, participants: Participant[], goals: Goals) {
  const yourScore = hasData(you) ? score(you, goals) : 0

  const ahead = participants
    .filter(person => !person.is_you && hasData(person))
    .map(person => score(person, goals))
    .filter(points => points > yourScore)

  if (ahead.length) return { value: `${Math.min(...ahead) - yourScore} pts`, detail: `behind #${ahead.length}` }
  if (participants.length > 1) return { value: 'Leading', detail: 'Nobody is ahead of you' }
  return { value: '—', detail: 'Add competitors' }
}

export function Highlights({ participants, goals, selected }: Props) {
  const you = participants.find(person => person.is_you)
  if (!you) return null

  const metric = metrics.find(item => item.key === selected) ?? metrics.find(item => item.key === 'steps')!
  const days = you.days ?? []
  const workoutDays = days.filter(day => (day.workouts ?? 0) > 0).length

  const [best] = days
    .filter(day => day[metric.key] != null)
    .sort((a, b) => (b[metric.key] ?? 0) - (a[metric.key] ?? 0))

  const tiles = [
    { icon: Crown, label: 'Overall standing', ...standing(you, participants, goals) },
    {
      icon: TrendingUp,
      label: `Best ${metric.label.toLowerCase()} day`,
      value: best ? compact.format(best[metric.key]!) : '—',
      detail: best ? `${metric.unit} · ${weekdayLabel(best.date)} ${dateLabel(best.date)}` : 'No synced days yet',
    },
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
        {metrics.map(item => (
          <GoalLeader
            key={item.key}
            metric={item}
            participants={participants}/>
        ))}
      </div>
    </section>
  )
}
