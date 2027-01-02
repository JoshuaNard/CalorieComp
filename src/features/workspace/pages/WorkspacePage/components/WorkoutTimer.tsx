import { useEffect, useState } from 'react'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import { elapsedLabel } from '@/features/workspace/components/WorkoutSession/workoutTimes'

/** How long the workout has been going, without its pauses. */
export function WorkoutTimer({ workout }: { workout: Workout }) {
  const [, tick] = useState(0)

  useEffect(() => {
    if (workout.paused_at) return
    const timer = setInterval(() => tick(count => count + 1), 1000)
    return () => clearInterval(timer)
  }, [workout.paused_at])

  return <span className="tab-bar-time">{elapsedLabel(workout, Date.now())}</span>
}
