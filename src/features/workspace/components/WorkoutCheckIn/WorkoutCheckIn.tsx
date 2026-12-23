import { Button, Input, InputNumber, Modal, Select } from 'antd'
import { Bell, BellOff, Dumbbell, ImagePlus, RotateCcw } from 'lucide-react'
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
type Details = WorkoutResults & { caption: string }

const emptyDetails: Details = { minutes: null, calories: null, distance: null, caption: '' }
const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function workoutSummary(results: WorkoutResults) {
  return [
    results.minutes != null && `${decimal.format(results.minutes)} min`,
    results.calories != null && `${decimal.format(results.calories)} kcal`,
    results.distance != null && `${decimal.format(results.distance)} km`,
  ].filter(Boolean).join(' · ')
}

function hasResults(results?: WorkoutResults | null): results is WorkoutResults {
  return Boolean(results && Object.values(results).some(value => value != null))
}

function WorkoutCheckIn({ token, refreshVersion, onPosted }: { token: string; refreshVersion?: number; onPosted?: () => void }) {
  const [pending, setPending] = useState<CheckIn[]>([])
  const [current, setCurrent] = useState<CheckIn | null>(null)
  const [front, setFront] = useState<CapturedPhoto | null>(null)
  const [rear, setRear] = useState<CapturedPhoto | null>(null)
  const [busy, setBusy] = useState(false)
  const [exerciseType, setExerciseType] = useState('WORKOUT')
  const [recent, setRecent] = useState<RecentWorkout[]>([])
  const [attached, setAttached] = useState<string | null>(null)
  const [details, setDetails] = useState<Details>(emptyDetails)
  const [error, setError] = useState('')
  const [alertStatus, setAlertStatus] = useState<Awaited<ReturnType<typeof notificationStatus>>>(null)
  const [alertBusy, setAlertBusy] = useState(false)
  const [alertOpen, setAlertOpen] = useState(false)
  const [alertError, setAlertError] = useState('')
  const linkId = useRef(new URLSearchParams(window.location.search).get('checkin'))
  const shown = useRef(new Set<number>())

  const loadPending = useCallback(async () => {
    try {
      const result = await apiRequest<{ pending: CheckIn[]; recent_workouts?: RecentWorkout[] }>('/check-ins/', token)
      setPending(result.pending)
      setRecent(result.recent_workouts ?? [])
      const linked = linkId.current && result.pending.find(item => String(item.id) === linkId.current)
      const newest = linked || result.pending.find(item => !shown.current.has(item.id))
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
    setExerciseType(current?.type || 'WORKOUT')
    setAttached(null)
    setDetails(emptyDetails)
  }, [current?.id, current?.type])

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

  async function start() {
    setBusy(true)
    setError('')
    try {
      if (pending.length) {
        open(pending[0])
      } else {
        const checkin = await apiRequest<CheckIn>('/check-ins/', token, { method: 'POST' })
        setPending(items => [checkin, ...items])
        open(checkin)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start your workout check-in.')
    } finally {
      setBusy(false)
    }
  }

  function close() {
    setCurrent(null)
    setFront(null)
    setRear(null)
    setError('')
  }

  async function post() {
    if (!current || !front || !rear) return
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      body.append('front', front.file)
      body.append('rear', rear.file)
      body.append('exercise_type', exerciseType)
      body.append('captured_at', rear.takenAt.toISOString())
      if (attached) body.append('workout_key', attached)
      // Synced results take precedence, so only send typed values when nothing synced is attached.
      if (!syncedResults) for (const field of ['minutes', 'calories', 'distance'] as const) {
        if (details[field] != null) body.append(field, String(details[field]))
      }
      if (details.caption.trim()) body.append('caption', details.caption.trim())
      await apiRequest(`/check-ins/${current.id}/`, token, { method: 'POST', body })
      setPending(items => items.filter(item => item.id !== current.id))
      if (attached) setRecent(items => items.filter(item => item.key !== attached))
      close()
      onPosted?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not post your check-in.')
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
  const syncedResults = attachedWorkout ?? (hasResults(current?.results) ? current?.results : null)
  const typeLocked = Boolean(current?.linked_workout || attachedWorkout)

  function attach(key: string | null) {
    setAttached(key)
    const workout = recent.find(item => item.key === key)
    if (workout) setExerciseType(workout.type)
  }
  return <>
    <Button type="primary" icon={<Dumbbell size={16}/>} loading={busy && !current} onClick={start}>{pending.length ? 'Finish check-in' : 'Workout check-in'}</Button>
    <Button icon={alertStatus?.subscribed ? <Bell size={16}/> : <BellOff size={16}/>} aria-label="Workout notification settings" title="Workout alerts"
      onClick={() => { setAlertError(''); setAlertOpen(true) }}/>
    {error && !current && <span className="checkin-inline-error" role="alert">{error}</span>}
    <Modal title="Workout alerts" className="workspace-modal" open={alertOpen} footer={null} onCancel={() => setAlertOpen(false)}>
      <p>Get a reminder to capture a front and rear camera photo when a workout is detected. On iPhone, add CalorieComp to your Home Screen and open it there first.</p>
      {alertError && <StatusMessage kind="error">{alertError}</StatusMessage>}
      <Button type="primary" loading={alertBusy} icon={<Bell size={16}/>} onClick={toggleAlerts}>
        {alertStatus?.subscribed ? 'Turn off notifications' : 'Enable notifications'}
      </Button>
    </Modal>
    {current && <Modal title={bothCaptured ? 'Review check-in' : 'Workout camera'} className="workspace-modal workout-camera-modal"
      open onCancel={close} closable={!busy} keyboard={!busy} mask={{ closable: false }} footer={[
        <Button key="skip" type="text" disabled={busy} onClick={skip}>Skip</Button>,
        ...(bothCaptured ? [
          <Button key="retake" icon={<RotateCcw size={15}/>} disabled={busy} onClick={() => { setFront(null); setRear(null); setError('') }}>Retake</Button>,
          <Button key="post" type="primary" icon={<ImagePlus size={16}/>} loading={busy} onClick={post}>Post to friends</Button>,
        ] : []),
      ]}>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {current && !bothCaptured && <LiveCamera key={front ? 'rear' : 'front'} side={front ? 'rear' : 'front'}
        frontPreview={front?.url} onCapture={capture}/>}
      {current && front && rear && <>
        <div className="checkin-review-pair">
          <img className="checkin-review-main" src={rear.url} alt="Captured workout"/>
          <img className="checkin-review-inset" src={front.url} alt="Captured selfie"/>
        </div>
        <section className="checkin-details" aria-label="Workout details">
          <h3>Workout details</h3>
          {!current.linked_workout && recent.length > 0 && <label className="checkin-type-field">Attach a synced workout
            <Select aria-label="Attach a synced workout" value={attached ?? ''} onChange={value => attach(value || null)}
              options={[{ value: '', label: 'Enter details myself' }, ...recent.map(workout => ({
                value: workout.key,
                label: `${workoutName(workout.type)} · ${timeFormat.format(new Date(workout.started_at))}${hasResults(workout) ? ` · ${workoutSummary(workout)}` : ''}`,
              }))]}/>
          </label>}
          <label className="checkin-type-field">Workout type
            <Select aria-label="Workout type" value={exerciseType} onChange={setExerciseType} disabled={typeLocked}
              options={[
                ...WORKOUT_TYPES,
                ...(exerciseType && !WORKOUT_TYPES.some(item => item.value === exerciseType)
                  ? [{ value: exerciseType, label: workoutName(exerciseType) }] : []),
              ]}/>
          </label>
          {syncedResults && hasResults(syncedResults)
            ? <p className="checkin-synced-results"><strong>From your synced workout</strong>{workoutSummary(syncedResults)}</p>
            : <div className="checkin-detail-inputs">
              <label>Duration (min)<InputNumber aria-label="Duration in minutes" min={0} max={1440} value={details.minutes}
                onChange={value => setDetails(current => ({ ...current, minutes: value }))}/></label>
              <label>Energy (kcal)<InputNumber aria-label="Energy in kilocalories" min={0} max={10000} value={details.calories}
                onChange={value => setDetails(current => ({ ...current, calories: value }))}/></label>
              <label>Distance (km)<InputNumber aria-label="Distance in kilometers" min={0} max={500} step={0.1} value={details.distance}
                onChange={value => setDetails(current => ({ ...current, distance: value }))}/></label>
            </div>}
          <label className="checkin-type-field"><span>Description <span className="checkin-optional">Optional</span></span>
            <Input.TextArea aria-label="Description" placeholder="Add a description, like how it went or what you trained" maxLength={280} showCount autoSize={{ minRows: 2, maxRows: 4 }}
              value={details.caption} onChange={event => setDetails(current => ({ ...current, caption: event.target.value }))}/>
          </label>
        </section>
        <p className="checkin-post-note">Friends see when your photo was taken ({workoutTimeLabel(rear!.takenAt.toISOString())}). Your photos and workout details are shared with accepted friends.{!syncedResults && ' If this workout syncs from your Fitbit later, its recorded results replace what you entered.'}</p>
      </>}
    </Modal>}
  </>
}

export default WorkoutCheckIn
