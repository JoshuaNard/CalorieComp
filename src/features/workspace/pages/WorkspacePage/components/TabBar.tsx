import { Avatar, Badge } from 'antd'
import { Activity, House, Plus, Trophy, UsersRound } from 'lucide-react'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import type { Section } from '../hooks/useSection'
import { TabBarItem } from './TabBarItem'
import { WorkoutTimer } from './WorkoutTimer'
import './TabBar.css'

type Props = {
  section: Section
  name: string
  /** Friend requests waiting for an answer. */
  incomingCount: number
  /** The workout in progress, if any. */
  workout: Workout | null
  onSelect: (section: Section) => void
  onWorkout: () => void
}

export function TabBar({ section, name, incomingCount, workout, onSelect, onWorkout }: Props) {
  const requests = `${incomingCount} pending ${incomingCount === 1 ? 'request' : 'requests'}`

  return (
    <nav className="tab-bar" aria-label="Main">
      <div className="tab-bar-items">
        <TabBarItem
          label="Overview"
          icon={<House size={23} aria-hidden="true"/>}
          current={section === 'overview'}
          onClick={() => onSelect('overview')}/>

        <TabBarItem
          label="Competition"
          icon={<Trophy size={23} aria-hidden="true"/>}
          current={section === 'competition'}
          onClick={() => onSelect('competition')}/>

        <button
          type="button"
          className={`tab-bar-workout ${workout ? 'tab-bar-workout-active' : ''}`}
          aria-label={workout ? 'Open workout' : 'Start workout'}
          onClick={onWorkout}
        >
          <span className="tab-bar-workout-icon">
            {workout ? <Activity size={26} aria-hidden="true"/> : <Plus size={28} aria-hidden="true"/>}
          </span>

          {workout ? <WorkoutTimer workout={workout}/> : <span>Start</span>}
        </button>

        <TabBarItem
          label="Friends"
          description={incomingCount ? `Friends, ${requests}` : undefined}
          icon={<Badge count={incomingCount} size="small"><UsersRound size={23} aria-hidden="true"/></Badge>}
          current={section === 'friends'}
          onClick={() => onSelect('friends')}/>

        <TabBarItem
          label="Profile"
          icon={<Avatar size={25} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</Avatar>}
          current={section === 'profile'}
          onClick={() => onSelect('profile')}/>
      </div>
    </nav>
  )
}
