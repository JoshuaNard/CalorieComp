import { Button } from 'antd'
import { UserRoundPlus } from 'lucide-react'
import { hasData, score } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { CompetitorCard } from './CompetitorCard'

type Props = {
  participants: Participant[]
  goals: Goals
  onOpen: (username: string) => void
  onAdd: () => void
}

export function CompetitorCards({ participants, goals, onOpen, onAdd }: Props) {
  const points = (person: Participant) => hasData(person) ? score(person, goals) : -1

  const friends = participants
    .filter(person => !person.is_you)
    .sort((a, b) => points(b) - points(a) || a.username.localeCompare(b.username))

  return (
    <section className="competition-competitors" aria-labelledby="competition-competitors-title">
      <div className="competition-section-heading">
        <h2 id="competition-competitors-title">Competitors</h2>

        <Button
          type="text"
          icon={<UserRoundPlus size={15}/>}
          onClick={onAdd}
        >
          Add
        </Button>
      </div>

      {friends.length === 0 ? (
        <div className="competition-invite competition-empty-view">
          <p>Add friends to your competition to compare your week with theirs.</p>

          <Button
            type="primary"
            icon={<UserRoundPlus size={16}/>}
            onClick={onAdd}
          >
            Add friends
          </Button>
        </div>
      ) : (
        <div className="competition-competitor-cards">
          {friends.map(person => (
            <CompetitorCard
              key={person.username}
              person={person}
              participants={participants}
              goals={goals}
              onOpen={onOpen}/>
          ))}
        </div>
      )}
    </section>
  )
}
