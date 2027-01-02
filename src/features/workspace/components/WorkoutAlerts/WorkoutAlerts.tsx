import { Button } from 'antd'
import { Bell, BellOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  disableWorkoutNotifications, enableWorkoutNotifications, notificationStatus, pushSupported,
} from '@/features/workspace/components/WorkoutCheckIn/workoutNotifications'
import { errorMessage } from '@/shared/api/client'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import './WorkoutAlerts.css'

type AlertStatus = Awaited<ReturnType<typeof notificationStatus>>

/** Turns workout reminders on and off for this device. */
export function WorkoutAlerts({ token }: { token: string }) {
  const [status, setStatus] = useState<AlertStatus>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!pushSupported()) return
    let active = true

    const update = async () => {
      const latest = await notificationStatus(token).catch(() => null)
      if (active && latest) setStatus(latest)
    }

    void update()
    void navigator.serviceWorker.ready.then(update)

    return () => {
      active = false
    }
  }, [token])

  async function toggle() {
    setBusy(true)
    setError('')

    try {
      if (!status) {
        setError('Install CalorieComp on your Home Screen to enable workout notifications.')
        return
      }

      if (status.subscribed) await disableWorkoutNotifications(token)
      else await enableWorkoutNotifications(token, status)
      setStatus(await notificationStatus(token))
    } catch (caught) {
      setError(errorMessage(caught, 'Could not update notification settings.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="workout-alerts" aria-labelledby="workout-alerts-title">
      <h3 id="workout-alerts-title"><Bell size={16} aria-hidden="true"/>Workout alerts</h3>

      <p>
        Get a reminder to capture a front and rear camera photo when a workout is detected.
        On iPhone, add CalorieComp to your Home Screen and open it there first.
      </p>

      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <Button
        loading={busy}
        icon={status?.subscribed ? <BellOff size={16}/> : <Bell size={16}/>}
        onClick={toggle}
      >
        {status?.subscribed ? 'Turn off notifications' : 'Enable notifications'}
      </Button>
    </section>
  )
}
