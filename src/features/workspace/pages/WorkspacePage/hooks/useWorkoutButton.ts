import { useState } from 'react'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'

/** What the workout button opens: the camera to begin one, or the workout already in progress. */
export function useWorkoutButton() {
  const [active, setActive] = useState<Workout | null>(null)
  const [starting, setStarting] = useState(false)
  const [open, setOpen] = useState(false)
  const press = () => active ? setOpen(true) : setStarting(true)
  return { active, setActive, starting, setStarting, open, setOpen, press }
}
