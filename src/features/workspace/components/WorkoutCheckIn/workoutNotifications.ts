import { apiRequest } from '@/shared/api/client'

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

type PushStatus = { public_key: string | null; subscribed: boolean }

export async function notificationStatus(token: string) {
  if (!pushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration?.active) return null
  const subscription = await registration.pushManager.getSubscription()

  const endpointHash = subscription ? Array.from(new Uint8Array(await crypto.subtle.digest(
    'SHA-256', new TextEncoder().encode(subscription.endpoint),
  )), byte => byte.toString(16).padStart(2, '0')).join('') : ''

  const result = await apiRequest<PushStatus>(`/workout-notifications/${endpointHash ? `?endpoint_hash=${endpointHash}` : ''}`, token)
  return { registration, subscription, ...result }
}

function applicationServerKey(value: string) {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/')
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), char => char.charCodeAt(0))
}

export async function enableWorkoutNotifications(token: string, status: NonNullable<Awaited<ReturnType<typeof notificationStatus>>>) {
  if (!status.public_key) throw new Error('Workout notifications are not configured on this server.')

  const subscription = status.subscription ?? await status.registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(status.public_key),
  })

  await apiRequest('/workout-notifications/', token, {
    method: 'POST', body: JSON.stringify(subscription.toJSON()),
  })
}

export async function disableWorkoutNotifications(token: string) {
  if (!pushSupported()) return
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return

  try {
    await apiRequest('/workout-notifications/', token, {
      method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }),
    })
  } finally {
    await subscription.unsubscribe()
  }
}
