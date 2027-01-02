import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as notifications from '@/features/workspace/components/WorkoutCheckIn/workoutNotifications'
import { WorkoutAlerts } from './WorkoutAlerts'

vi.mock('@/features/workspace/components/WorkoutCheckIn/workoutNotifications')

type AlertStatus = NonNullable<Awaited<ReturnType<typeof notifications.notificationStatus>>>
const status = (subscribed: boolean) => ({ subscribed }) as AlertStatus

describe('WorkoutAlerts', () => {
  beforeEach(() => {
    vi.mocked(notifications.pushSupported).mockReturnValue(true)
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: new Promise(() => {}) } })
  })

  it('turns notifications on and off', async () => {
    vi.mocked(notifications.notificationStatus)
      .mockResolvedValueOnce(status(true))
      .mockResolvedValueOnce(status(false))
      .mockResolvedValue(status(true))

    render(<WorkoutAlerts token="token"/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off notifications' }))
    const enable = await screen.findByRole('button', { name: 'Enable notifications' })
    expect(notifications.disableWorkoutNotifications).toHaveBeenCalledWith('token')
    fireEvent.click(enable)
    expect(await screen.findByRole('button', { name: 'Turn off notifications' })).toBeInTheDocument()
    expect(notifications.enableWorkoutNotifications).toHaveBeenCalledWith('token', status(false))
  })

  it('explains what to do where notifications are not available', async () => {
    vi.mocked(notifications.pushSupported).mockReturnValue(false)
    render(<WorkoutAlerts token="token"/>)
    fireEvent.click(screen.getByRole('button', { name: 'Enable notifications' }))
    expect(await screen.findByText(/Install CalorieComp on your Home Screen/)).toBeInTheDocument()
  })
})
