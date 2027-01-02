import { Button, Input, Modal, Select } from 'antd'
import { Bell, BellOff, Dumbbell, ImagePlus, Play, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import { disableWorkoutNotifications, enableWorkoutNotifications, notificationStatus, pushSupported } from './workoutNotifications'
import type { CheckIn, RecentWorkout, WorkoutResults } from './types'
import { WORKOUT_TYPES, workoutName, workoutTimeLabel } from './workoutDisplay'
import LiveCamera from './LiveCamera'
import './WorkoutCheckIn.css'

type CapturedPhoto = { file: File; url: string; takenAt: Date }
type CameraSide = 'rear' | 'front'

const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function workoutSummary(results: WorkoutResults) {
  return [
    results.minutes != null && `${decimal.format(results.minutes)} min`,
    results.calories != null && `${decimal.format(results.calories)} kcal`,
    results.distance != null && `${decimal.format(results.distance)} km`,
  ].filter(Boolean).join(' · ')
}

/** One line to choose a workout by: "Running · Today · 6:42 PM · 45 min · 320 kcal". */
function workoutLabel(type: string, startedAt: string, results?: WorkoutResults | null) {
  return [workoutName(type), workoutTimeLabel(startedAt), results && workoutSummary(results)].filter(Boolean).join(' · ')
}

function WorkoutCheckIn({ token, refreshVersion, onChange }: {
  token: string
  refreshVersion?: number
  /** Called after a workout or check-in changes, since both show in the competition. */
  onChange?: () => void
}) {
  const [pending, setPending] = useState<CheckIn[]>([])
  const [inProgress, setInProgress] = useState(false)
  // Taking photos to begin a workout, rather than for one the watch recorded.
  const [starting, setStarting] = useState(false)
  const [current, setCurrent] = useState<CheckIn | null>(null)
  const [front, setFront] = useState<CapturedPhoto | null>(null)
  const [rear, setRear] = useState<CapturedPhoto | null>(null)
  const [busy, setBusy] = useState(false)
  const [exerciseType, setExerciseType] = useState<string>()
  const [recent, setRecent] = useState<RecentWorkout[]>([])
  const [attached, setAttached] = useState<string | null>(null)
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [alertStatus, setAlertStatus] = useState<Awaited<ReturnType<typeof notificationStatus>>>(null)
  const [alertBusy, setAlertBusy] = useState(false)
  const [alertOpen, setAlertOpen] = useState(false)
  const [alertError, setAlertError] = useState('')
  const linkId = useRef(new URLSearchParams(window.location.search).get('checkin'))
  const shown = useRef(new Set<number>())
  // A sync finishing in the background must not open a check-in over the photos being taken.
  const startingNow = useRef(false)
  startingNow.current = starting

  const loadPending = useCallback(async () => {
    try {
      const result = await apiRequest<{ workout_in_progress?: boolean; pending: CheckIn[]; recent_workouts?: RecentWorkout[] }>('/check-ins/', token)
      setPending(result.pending)
      setInProgress(result.workout_in_progress === true)
      setRecent(result.recent_workouts ?? [])
      const linked = linkId.current && result.pending.find(item => String(item.id) === linkId.current)
      const newest = linked || (!result.workout_in_progress && !startingNow.current && result.pending.find(item => !shown.current.has(item.id)))

      if (newest && !shown.current.has(newest.id)) {
        shown.current.add(newest.id)
        setCurrent(existing => existing ?? newest)
        linkId.current = null
        const url = new URL(window.location.href)
        url.searchParams.delete('checkin')
        window.history.replaceState({}, '', url)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load workout check-ins.')
    }
  }, [token])

  useEffect(() => {
    void loadPending()
  }, [loadPending, refreshVersion])

  useEffect(() => {
    if (!pushSupported()) return
    let active = true
    const update = () => notificationStatus(token).then(status => { if (active) setAlertStatus(status) }).catch(() => {})
    void update()
    navigator.serviceWorker.ready.then(() => { if (active) void update() })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    setExerciseType(current?.type)
  }, [current?.id, current?.type])
  useEffect(() => {
    setAttached(null)
    setCaption('')
  }, [current?.id])

  useEffect(() => {
    if (front) return () => URL.revokeObjectURL(front.url)
  }, [front])
  useEffect(() => {
    if (rear) return () => URL.revokeObjectURL(rear.url)
  }, [rear])

  function capture(side: CameraSide, file: File) {
    setError('')
    const photo = { file, url: URL.createObjectURL(file), takenAt: new Date() }
    if (side === 'front') setFront(photo)
    else setRear(photo)
  }

  function open(checkin: CheckIn) {
    shown.current.add(checkin.id)
    setError('')
    setFront(null)
    setRear(null)
    setCurrent(checkin)
  }

  function start() {
    close()
    setExerciseType(undefined)
    setCaption('')
    setStarting(true)
  }

  function close() {
    setCurrent(null)
    setStarting(false)
    setFront(null)
    setRear(null)
    setError('')
  }

  /** Begins the workout with its photos, or posts them for one the watch recorded. */
  async function submit() {
    if (!front || !rear || !exerciseType) return
    setBusy(true)
    setError('')

    try {
      const body = new FormData()
      body.append('front', front.file)
      body.append('rear', rear.file)
      body.append(current ? 'exercise_type' : 'type', exerciseType)
      body.append('captured_at', rear.takenAt.toISOString())
      if (current && attached) body.append('workout_key', attached)
      if (caption.trim()) body.append('caption', caption.trim())
      await apiRequest(current ? `/check-ins/${current.id}/` : '/workouts/', token, { method: 'POST', body })
      if (current) setPending(items => items.filter(item => item.id !== current.id))
      else setInProgress(true)
      close()
      onChange?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : current ? 'Could not post your check-in.' : 'Could not begin your workout.')
    } finally {
      setBusy(false)
    }
  }

  async function skip() {
    if (!current) return
    setBusy(true)

    try {
      await apiRequest(`/check-ins/${current.id}/`, token, { method: 'DELETE' })
      setPending(items => items.filter(item => item.id !== current.id))
      close()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not dismiss your check-in.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleAlerts() {
    setAlertBusy(true)
    setAlertError('')

    try {
      if (!alertStatus) {
        setAlertError('Install CalorieComp on your Home Screen to enable workout notifications.')
        return
      }

      if (alertStatus.subscribed) await disableWorkoutNotifications(token)
      else await enableWorkoutNotifications(token, alertStatus)
      setAlertStatus(await notificationStatus(token))
    } catch (caught) {
      setAlertError(caught instanceof Error ? caught.message : 'Could not update notification settings.')
    } finally {
      setAlertBusy(false)
    }
  }

  const bothCaptured = Boolean(front && rear)
  const attachedWorkout = recent.find(item => item.key === attached)
  const typeLocked = Boolean(current?.linked_workout || attachedWorkout)

  function attach(key: string | null) {
    setAttached(key)
    setExerciseType(recent.find(item => item.key === key)?.type ?? current?.type)
  }

  return (
    <>
      {!inProgress && (
        <Button
          type="primary"
          icon={<Play size={16}/>}
          onClick={start}
        >
          Begin workout
        </Button>
      )}

      {pending.length > 0 && <Button icon={<Dumbbell size={16}/>} onClick={() => open(pending[0])}>Finish check-in</Button>}

      <Button
        icon={alertStatus?.subscribed ? <Bell size={16}/> : <BellOff size={16}/>}
        aria-label="Workout notification settings"
        title="Workout alerts"
        onClick={() => { setAlertError(''); setAlertOpen(true) }}/>

      {error && !current && !starting && <span className="checkin-inline-error" role="alert">{error}</span>}

      <Modal
        title="Workout alerts"
        className="workspace-modal"
        open={alertOpen}
        footer={null}
        onCancel={() => setAlertOpen(false)}
      >
        <p>Get a reminder to capture a front and rear camera photo when a workout is detected. On iPhone, add CalorieComp to your Home Screen and open it there first.</p>
        {alertError && <StatusMessage kind="error">{alertError}</StatusMessage>}

        <Button
          type="primary"
          loading={alertBusy}
          icon={<Bell size={16}/>}
          onClick={toggleAlerts}
        >
          {alertStatus?.subscribed ? 'Turn off notifications' : 'Enable notifications'}
        </Button>
      </Modal>

      {(current || starting) && (
        <Modal
          title={!bothCaptured ? 'Workout camera' : starting ? 'Choose your workout' : 'Review check-in'}
          className="workspace-modal workout-camera-modal"
          open
          onCancel={close}
          closable={!busy}
          keyboard={!busy}
          mask={{ closable: false }}
          footer={[
            ...(current ? [<Button
              key="skip"
              type="text"
              disabled={busy}
              onClick={skip}
            >
              Skip
            </Button>] : []),
            ...(bothCaptured ? [
              <Button
                key="retake"
                icon={<RotateCcw size={15}/>}
                disabled={busy}
                onClick={() => { setFront(null); setRear(null); setError('') }}
              >
                Retake
              </Button>,
            ] : []),
            ...(bothCaptured && exerciseType ? [
              <Button
                key="submit"
                type="primary"
                icon={starting ? <Play size={16}/> : <ImagePlus size={16}/>}
                loading={busy}
                onClick={submit}
              >
                {starting ? 'Begin workout' : 'Post to friends'}
              </Button>,
            ] : []),
          ]}
        >
          {error && <StatusMessage kind="error">{error}</StatusMessage>}

          {!bothCaptured && (
            <LiveCamera
              key={front ? 'rear' : 'front'}
              side={front ? 'rear' : 'front'}
              frontPreview={front?.url}
              onCapture={capture}/>
          )}

          {front && rear && (
            <>
              <div className="checkin-review-pair">
                <img
                  className="checkin-review-main"
                  src={rear.url}
                  alt="Captured workout"/>

                <img
                  className="checkin-review-inset"
                  src={front.url}
                  alt="Captured selfie"/>
              </div>

              <section className="checkin-details" aria-label="Workout details">
                {current && (
                  <label className="checkin-type-field">
                    Workout
                    <Select
                      aria-label="Workout"
                      value={attached ?? ''}
                      onChange={value => attach(value || null)}
                      options={[
                        { value: '', label: workoutLabel(current.type, current.started_at, current.results) },
                        ...(current.linked_workout ? [] : recent.map(workout => ({
                          value: workout.key, label: workoutLabel(workout.type, workout.started_at, workout),
                        }))),
                      ]}/>
                  </label>
                )}

                <label className="checkin-type-field">
                  Workout type
                  <Select
                    aria-label="Workout type"
                    placeholder="Choose what you're doing"
                    value={exerciseType}
                    onChange={setExerciseType}
                    disabled={typeLocked}
                    options={[
                      ...WORKOUT_TYPES,
                      ...(exerciseType && !WORKOUT_TYPES.some(item => item.value === exerciseType)
                        ? [{ value: exerciseType, label: workoutName(exerciseType) }] : []),
                    ]}/>
                </label>

                <label className="checkin-type-field">
                  <span>Description <span className="checkin-optional">Optional</span></span>

                  <Input.TextArea
                    aria-label="Description"
                    placeholder="Add a description, like how it went or what you trained"
                    maxLength={280}
                    showCount
                    autoSize={{ minRows: 2, maxRows: 4 }}
                    value={caption}
                    onChange={event => setCaption(event.target.value)}/>
                </label>
              </section>

              <p className="checkin-post-note">
                {starting
                  ? 'Your photos and workout are shared with accepted friends when the workout ends.'
                  : `Friends see when your photo was taken (${workoutTimeLabel(rear.takenAt.toISOString())}). Your photos and workout details are shared with accepted friends.`}
              </p>
            </>
          )}
        </Modal>
      )}
    </>
  )
}

export default WorkoutCheckIn
