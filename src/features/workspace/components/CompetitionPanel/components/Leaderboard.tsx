import { Button } from 'antd'
import { UserRoundPlus } from 'lucide-react'
import { MetricFilters } from '@/features/workspace/components/MetricFilters/MetricFilters'
import { hasData, metrics, score } from '../competitionGoals'
import type { Goals, MetricChoice, Participant } from '../competitionGoals'
import { LeaderboardRow } from './LeaderboardRow'

type Props = {
  participants: Participant[]
  goals: Goals
  selected: MetricChoice
  disabled?: boolean
  onSelect: (metric: MetricChoice) => void
  onOpen: (username: string) => void
  onChooseCompetitors: () => void
}

const choices: { key: MetricChoice; name: string }[] = [{ key: 'overall', name: 'Overall' }, ...metrics]

export function Leaderboard({ participants, goals, selected, disabled, onSelect, onOpen, onChooseCompetitors }: Props) {
  const metric = metrics.find(item => item.key === selected)

  const valueOf = (person: Participant) => {
    if (metric) return person[metric.key]
    return hasData(person) ? score(person, goals) : null
  }

  const ranked = participants
    .map(person => ({ person, value: valueOf(person) }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.person.username.localeCompare(b.person.username))

  return (
    <section className="competition-board" aria-label="Competition leaderboard">
      <div className="competition-board-heading">
        <div>
          <h2>Leaderboard</h2>
          <p>{metric ? metric.label : 'Balanced progress across all five goals'}</p>
        </div>

        <Button
          icon={<UserRoundPlus size={16}/>}
          disabled={disabled}
          onClick={onChooseCompetitors}
        >
          Choose competitors
        </Button>
      </div>

      <MetricFilters
        label="Leaderboard metric"
        options={choices}
        selected={selected}
        onSelect={onSelect}/>

      <div className="competition-board-columns">
        <span>Rank / competitor</span>
        <span>{metric ? metric.label : 'Goal score'}</span>
      </div>

      {ranked.map(({ person, value }) => (
        <LeaderboardRow
          key={person.username}
          person={person}
          rank={ranked.findIndex(item => item.value === value) + 1}
          value={value}
          metric={metric}
          goals={goals}
          onOpen={onOpen}/>
      ))}

      {participants.length === 1 && (
        <div className="competition-invite">
          <p>Ready for some friendly competition?</p>

          <Button
            type="primary"
            icon={<UserRoundPlus size={16}/>}
            disabled={disabled}
            onClick={onChooseCompetitors}
          >
            Add friends
          </Button>
        </div>
      )}

      {!metric && (
        <p className="competition-scoring-note">
          Each goal contributes up to 20 points. Missing or unshared metrics contribute zero.
        </p>
      )}
    </section>
  )
}
