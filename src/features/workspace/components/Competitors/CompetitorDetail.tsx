import { Avatar, Modal } from 'antd'
import { hasData, overallRank, score } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import type { Goals, Participant } from '@/features/workspace/components/CompetitionPanel/competitionGoals'
import { ActivityRings } from '@/features/workspace/components/GoalRings/ActivityRings'
import { WorkoutFeed } from '@/features/workspace/components/WorkoutFeed/WorkoutFeed'
import { CompetitorStats } from './CompetitorStats'
import { DailyComparison } from './DailyComparison'
import { HeadToHead } from './HeadToHead'
import { RecentWorkouts } from './RecentWorkouts'
import { gapClass, gapLabel, initial, scoreGap } from './competitorDisplay'

type Props = {
  token: string
  username: string | null
  participants: Participant[]
  goals: Goals
  since: string
  onClose: () => void
}

export function CompetitorDetail({ token, username, participants, goals, since, onClose }: Props) {
  const person = participants.find(item => item.username === username)
  const you = participants.find(item => item.is_you)
  const rank = person ? overallRank(person, participants, goals) : null
  const gap = person ? scoreGap(person, you, goals) : null
  const rankLabel = rank == null ? 'Unranked' : `#${rank} of ${participants.length}`
  const points = person && hasData(person) ? `${score(person, goals)} points` : 'No points yet'
  const title = person?.is_you ? 'Your week' : `${person?.username}'s week`

  return (
    <Modal
      className="workspace-modal competitor-modal"
      width={720}
      open={Boolean(person)}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      title={person ? title : ''}
    >
      {person && (
        <div className="competitor-detail">
          <section className="competitor-hero">
            <Avatar size={52}>{initial(person.username)}</Avatar>

            <div>
              <h2>{person.is_you ? 'You' : person.username}</h2>
              <p>{`${rankLabel} · ${points}`}</p>
              {gap != null && <p className={gapClass(gap)}>{gapLabel(gap)}</p>}
            </div>

            <ActivityRings person={person} goals={goals}/>
          </section>

          <CompetitorStats person={person} goals={goals}/>

          {!person.is_you && you && (
            <HeadToHead
              person={person}
              you={you}
              goals={goals}/>
          )}

          <DailyComparison
            person={person}
            you={you}
            goals={goals}/>

          {!person.is_you && (
            <RecentWorkouts
              token={token}
              person={person}
              since={since}/>
          )}

          <WorkoutFeed
            token={token}
            username={you?.username}
            only={[person.username]}
            title={person.is_you ? 'Your posts' : `${person.username}'s posts`}
            description="Workout check-ins · last 30 days"/>

          <p className="competitor-note">Progress is measured against your weekly goals so everyone is compared on the same targets.</p>
        </div>
      )}
    </Modal>
  )
}
