import { Button } from 'antd'
import { Pencil, Play, RotateCcw, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import { workoutName, workoutTimeLabel } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import WorkoutEditor from './WorkoutEditor'
import { canResume, elapsedLabel, lengthLabel } from './workoutTimes'
import type { Workout } from './workoutTimes'
import './WorkoutTracker.css'

type Props = {
  token: string
  /** Changes after each sync, which may have ended a forgotten workout. */
  refreshVersion?: number
}

/** Begin and end a workout, and resume or correct the last one. */
function WorkoutTracker({ token, refreshVersion }: Props) {
  const [active, setActive] = useState<Workout | null>(null)
  const [last, setLast] = useState<Workout | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [editing, setEditing] = useState<Workout | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const latestLoad = useRef(0)

  const load = useCallback(async () => {
    const id = ++latestLoad.current
    const result = await apiRequest<{ active: Workout | null; recent: Workout[] }>('/workouts/', token)
    // A slower, older answer must not undo a newer one.
    if (id !== latestLoad.current) return
    setActive(result.active ?? null)
    setLast(result.recent?.[0] ?? null)
    setNow(Date.now())
    setLoaded(true)
  }, [token])

  useEffect(() => {
    load().catch(caught => setError(caught instanceof Error ? caught.message : 'Could not load your workouts.'))
  }, [load, refreshVersion])

  // The timer counts from the start time, so it stays right after the phone sleeps.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), active ? 1000 : 60_000)
    return () => clearInterval(timer)
  }, [active])

  async function change(path: string, options: RequestInit) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(path, token, options)
      setEditing(null)
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your workout.')
    } finally {
      setBusy(false)
    }
  }

  const edit = (workout: Workout) => { setError(''); setEditing(workout) }

  return <section className={`workout-tracker ${active ? 'workout-tracker-active' : ''}`} aria-label="Workout">
    {error && !editing && <StatusMessage kind="error">{error}</StatusMessage>}
    {active ? <div className="workout-tracker-row">
      <div className="workout-tracker-info">
        <span>{workoutName(active.type)} in progress</span>
        <strong className="workout-tracker-time" role="timer">{elapsedLabel(active.started_at, now)}</strong>
      </div>
      <div className="workout-tracker-actions">
        <Button aria-label="Edit workout" icon={<Pencil size={16}/>} disabled={busy} onClick={() => edit(active)}/>
        <Button type="primary" danger size="large" icon={<Square size={15}/>} loading={busy && !editing}
          onClick={() => change(`/workouts/${active.id}/end/`, { method: 'POST' })}>End workout</Button>
      </div>
    </div> : <>
      <Button block type="primary" size="large" icon={<Play size={16}/>} disabled={!loaded && !error} loading={busy && !editing}
        onClick={() => change('/workouts/', { method: 'POST' })}>Begin workout</Button>
      {last?.ended_at && <div className="workout-tracker-row workout-tracker-last">
        <div className="workout-tracker-info">
          <strong>{workoutName(last.type)} · {lengthLabel(last.started_at, last.ended_at)}</strong>
          <span>{workoutTimeLabel(last.started_at, new Date(now))}</span>
          {last.ended_by === 'heart_rate' && <span>Ended automatically when your heart rate dropped</span>}
        </div>
        <div className="workout-tracker-actions">
          {canResume(last, now) && <Button icon={<RotateCcw size={15}/>} disabled={busy}
            onClick={() => change(`/workouts/${last.id}/resume/`, { method: 'POST' })}>Resume</Button>}
          <Button aria-label="Edit last workout" icon={<Pencil size={16}/>} disabled={busy} onClick={() => edit(last)}/>
        </div>
      </div>}
    </>}
    {editing && <WorkoutEditor key={editing.id} workout={editing} busy={busy} error={error}
      onClose={() => { setError(''); setEditing(null) }}
      onSave={changes => change(`/workouts/${editing.id}/`, { method: 'PATCH', body: JSON.stringify(changes) })}
      onDelete={() => change(`/workouts/${editing.id}/`, { method: 'DELETE' })}/>}
  </section>
}

export default WorkoutTracker
