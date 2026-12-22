import { Activity, Bike, Dumbbell, Footprints, Mountain, Waves } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export const WORKOUT_TYPES = [
  { value: 'WORKOUT', label: 'Workout' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'WALKING', label: 'Walking' },
  { value: 'BIKING', label: 'Cycling' },
  { value: 'STRENGTH_TRAINING', label: 'Strength training' },
  { value: 'AEROBIC_WORKOUT', label: 'Aerobic workout' },
  { value: 'HIKING', label: 'Hiking' },
  { value: 'SWIMMING', label: 'Swimming' },
]

export function workoutName(type: string) {
  const known = WORKOUT_TYPES.find(item => item.value === type)
  if (known) return known.label
  if (!type || type.endsWith('UNSPECIFIED')) return 'Workout'
  const label = type.replaceAll('_', ' ').toLowerCase()
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function workoutIcon(type: string): LucideIcon {
  if (/BIK|CYCL/.test(type)) return Bike
  if (/HIK/.test(type)) return Mountain
  if (/SWIM/.test(type)) return Waves
  if (/RUN|WALK/.test(type)) return Footprints
  if (/STRENGTH|WEIGHT/.test(type)) return Dumbbell
  return Activity
}
