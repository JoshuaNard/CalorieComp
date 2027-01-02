import { Button, Modal } from 'antd'
import { Activity, Flame, Footprints, Heart, Pause, Pencil, Play, Route, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import { timeAgo, workoutName } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import { WorkoutEditor } from './WorkoutEditor'
import { canResume, elapsedLabel } from './workoutTimes'
import './WorkoutSession.css'

/** Opening the workout fetches new numbers from the watch, then again about this often while it stays open. */
const STATS_MS = 60 * 1000
const SEEN_KEY = 'caloriecomp-seen-workout'
const whole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

type Props = {
  token: string
  /** Changes when a workout begins, and after each sync, which may have ended a forgotten one. */
  refreshVersion?: number
  /** Whether the workout is open on screen. */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the workout in progress as it changes, and null without one. */
  onActiveChange?: (workout: Workout | null) => void
  /** Called after a workout changes, since it shows in the feed and the competition. */
  onChange?: () => void
}

/** The screen for the workout in progress, and a floating notice when one has ended by itself. */
export function WorkoutSession({ token, refreshVersion, open, onOpenChange, onActiveChange, onChange }: Props) {
  const [workout, setWorkout] = useState<Workout | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fetching, setFetching] = useState(false)
  const [fetchFailed, setFetchFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const latestLoad = useRef(0)
  const isOpen = useRef(false)
  isOpen.current = open

  const load = useCallback(async () => {
    const id = ++latestLoad.current

    try {
      const result = await apiRequest<{ active?: Workout | null; recent?: Workout[] }>('/workouts/', token)
      // A slower, older answer must not undo a newer one.
      if (id !== latestLoad.current) return
      const last = result.recent?.[0]
      // A workout that ended by itself stays reachable until it has been looked at.
      const endedByItself = last?.ended_by === 'heart_rate' && canResume(last, Date.now()) && localStorage.getItem(SEEN_KEY) !== String(last.id)
      setNow(Date.now())
      setWorkout(existing => result.active ?? (endedByItself ? last : isOpen.current && last?.id === existing?.id ? last ?? null : null))
    } catch { /* The next sync loads it again. */ }
  }, [token])

  useEffect(() => { void load() }, [load, refreshVersion])

  const id = workout?.id
  const ended = Boolean(workout?.ended_at)
  const active = workout !== null && !ended
  const ticking = active && !workout.paused_at

  useEffect(() => {
    onActiveChange?.(active ? workout : null)
  }, [active, workout, onActiveChange])

  // The timer counts from the start time, so it stays right after the phone sleeps.
  useEffect(() => {
    if (!ticking) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])

  useEffect(() => {
    if (!open || id === undefined) return
    let current = true

    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      setFetching(true)
      // Only the numbers: a pause or edit made meanwhile must not be undone.
      apiRequest<Workout & { stats_failed?: boolean }>(`/workouts/${id}/stats/`, token, { method: 'POST' })
        .then(latest => {
          if (!current) return
          setWorkout(existing => existing?.id === id ? { ...existing, stats: latest.stats } : existing)
          setFetchFailed(latest.stats_failed === true)
        })
        .catch(() => { if (current) setFetchFailed(true) })
        .finally(() => { if (current) setFetching(false) })
    }

    refresh()
    const timer = setInterval(refresh, STATS_MS)
    // Coming back to the app with the workout open counts as opening it.
    document.addEventListener('visibilitychange', refresh)

    return () => {
      current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [open, id, ended, token])

  async function change(path: string, options: RequestInit = { method: 'POST' }) {
    if (!workout) return
    setBusy(true)
    setError('')

    try {
      const updated = await apiRequest<Workout | undefined>(`/workouts/${workout.id}/${path}`, token, options)
      latestLoad.current++
      setEditing(false)
      setNow(Date.now())
      setWorkout(updated ?? null)
      if (!updated) onOpenChange(false)
      onChange?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your workout.')
    } finally {
      setBusy(false)
    }
  }

  function close() {
    onOpenChange(false)
    setEditing(false)
    setError('')

    if (workout?.ended_at) {
      localStorage.setItem(SEEN_KEY, String(workout.id))
      setWorkout(null)
    }
  }

  if (!workout) return null

  const { stats } = workout
  const heart = stats?.heart_rate

  const tiles = [
    { label: 'Calories', icon: Flame, value: stats?.calories, format: whole, unit: 'kcal' },
    { label: 'Steps', icon: Footprints, value: stats?.steps, format: whole, unit: '' },
    { label: 'Heart rate', icon: Heart, value: ended ? heart?.average : heart?.latest, format: whole, unit: ended ? 'bpm avg' : 'bpm' },
    { label: 'Highest heart rate', icon: Activity, value: heart?.max, format: whole, unit: 'bpm' },
    { label: 'Distance', icon: Route, value: stats?.distance, format: decimal, unit: 'km' },
  ]

  const status = ended ? (workout.ended_by === 'heart_rate' ? 'Ended by itself and posted to friends' : 'Posted to friends')
    : workout.paused_at ? 'Paused' : 'In progress'

  return (
    <>
      {!open && ended && (
        <Button
          type="primary"
          className="workout-floating"
          icon={<Activity size={17}/>}
          onClick={() => { setNow(Date.now()); onOpenChange(true) }}
        >
          Workout ended
        </Button>
      )}

      <Modal
        title={workoutName(workout.type)}
        className="workspace-modal"
        open={open}
        onCancel={close}
        footer={null}
        destroyOnHidden
      >
        <div className="workout-session">
          {error && !editing && <StatusMessage kind="error">{error}</StatusMessage>}

          <div className="workout-session-clock">
            <strong role="timer">{elapsedLabel(workout, now)}</strong>
            <span>{status}</span>
          </div>

          <dl className="workout-session-stats">
            {tiles.map(({ label, icon: Icon, value, format, unit }) => (
              <div key={label}>
                <dt><Icon size={14} aria-hidden="true"/>{label}</dt>
                <dd>{value == null ? '–' : <>{format.format(value)} <small>{unit}</small></>}</dd>
              </div>
            ))}
          </dl>

          <p className="workout-session-note" role="status">
            {fetching ? 'Syncing your tracker data…' : fetchFailed ? "Couldn't sync just now. Trying again in a minute."
              : heart ? `From your tracker, last heart rate ${timeAgo(heart.latest_at)}.` : 'Numbers appear once your tracker syncs.'}
          </p>

          <div className="workout-session-actions">
            {ended ? (
              <>
                {canResume(workout, now) && (
                  <Button
                    size="large"
                    icon={<Play size={16}/>}
                    disabled={busy}
                    onClick={() => change('resume/')}
                  >
                    Resume
                  </Button>
                )}

                <Button
                  size="large"
                  icon={<Pencil size={16}/>}
                  disabled={busy}
                  onClick={() => { setError(''); setEditing(true) }}
                >
                  Edit
                </Button>

                <Button
                  size="large"
                  type="primary"
                  onClick={close}
                >
                  Done
                </Button>
              </>
            ) : (
              <>
                {workout.paused_at
                  ? (
                    <Button
                      size="large"
                      icon={<Play size={16}/>}
                      disabled={busy}
                      onClick={() => change('resume/')}
                    >
                      Resume
                    </Button>
                  )
                  : (
                    <Button
                      size="large"
                      icon={<Pause size={16}/>}
                      disabled={busy}
                      onClick={() => change('pause/')}
                    >
                      Pause
                    </Button>
                  )}

                <Button
                  size="large"
                  type="primary"
                  danger
                  icon={<Square size={15}/>}
                  disabled={busy}
                  onClick={() => change('end/')}
                >
                  End workout
                </Button>
              </>
            )}
          </div>
        </div>
      </Modal>

      {editing && (
        <WorkoutEditor
          workout={workout}
          busy={busy}
          error={error}
          onClose={() => { setError(''); setEditing(false) }}
          onSave={changes => change('', { method: 'PATCH', body: JSON.stringify(changes) })}
          onDelete={() => change('', { method: 'DELETE' })}/>
      )}
    </>
  )
}
