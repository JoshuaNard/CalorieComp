import { Button, Modal, Select } from 'antd'
import { Bell, BellOff, Dumbbell, ImagePlus, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import { disableWorkoutNotifications, enableWorkoutNotifications, notificationStatus, pushSupported } from './workoutNotifications'
import type { CheckIn } from './types'
import LiveCamera from './LiveCamera'
import './WorkoutCheckIn.css'

type CapturedPhoto = { file: File; url: string }
type CameraSide = 'rear' | 'front'

function WorkoutCheckIn({ token, refreshVersion }: { token: string; refreshVersion?: number }) {
  const [pending, setPending] = useState<CheckIn[]>([])
  const [current, setCurrent] = useState<CheckIn | null>(null)
  const [front, setFront] = useState<CapturedPhoto | null>(null)
  const [rear, setRear] = useState<CapturedPhoto | null>(null)
  const [busy, setBusy] = useState(false)
  const [exerciseType, setExerciseType] = useState('WORKOUT')
  const [error, setError] = useState('')
  const [alertStatus, setAlertStatus] = useState<Awaited<ReturnType<typeof notificationStatus>>>(null)
  const [alertBusy, setAlertBusy] = useState(false)
  const [alertOpen, setAlertOpen] = useState(false)
  const [alertError, setAlertError] = useState('')
  const linkId = useRef(new URLSearchParams(window.location.search).get('checkin'))
  const shown = useRef(new Set<number>())

  const loadPending = useCallback(async () => {
    try {
      const result = await apiRequest<{ pending: CheckIn[] }>('/check-ins/', token)
      setPending(result.pending)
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
  }, [current?.id, current?.type])

  useEffect(() => {
    if (front) return () => URL.revokeObjectURL(front.url)
  }, [front])
  useEffect(() => {
    if (rear) return () => URL.revokeObjectURL(rear.url)
  }, [rear])

  function capture(side: CameraSide, file: File) {
    setError('')
    const photo = { file, url: URL.createObjectURL(file) }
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
      await apiRequest(`/check-ins/${current.id}/`, token, { method: 'POST', body })
      setPending(items => items.filter(item => item.id !== current.id))
      close()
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
        <label className="checkin-type-field">Workout type
          <Select aria-label="Workout type" value={exerciseType} onChange={setExerciseType} disabled={Boolean(current.linked_workout)}
            options={[
              { value: 'WORKOUT', label: 'Workout' },
              { value: 'RUNNING', label: 'Running' },
              { value: 'WALKING', label: 'Walking' },
              { value: 'BIKING', label: 'Cycling' },
              { value: 'STRENGTH_TRAINING', label: 'Strength training' },
              { value: 'AEROBIC_WORKOUT', label: 'Aerobic workout' },
              { value: 'HIKING', label: 'Hiking' },
              { value: 'SWIMMING', label: 'Swimming' },
              ...(current.type && !['WORKOUT', 'RUNNING', 'WALKING', 'BIKING', 'STRENGTH_TRAINING', 'AEROBIC_WORKOUT', 'HIKING', 'SWIMMING'].includes(current.type)
                ? [{ value: current.type, label: current.type.replaceAll('_', ' ').toLowerCase() }] : []),
            ]}/>
        </label>
        <p className="checkin-post-note">Your photos and synced workout results will be shared with accepted friends. Results appear after your Fitbit syncs.</p>
      </>}
    </Modal>}
  </>
}

export default WorkoutCheckIn
