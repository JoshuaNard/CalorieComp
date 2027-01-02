import { useState } from 'react'
import type { OuraStatus } from '@/features/workspace/types'
import { apiRequest, errorMessage } from '@/shared/api/client'
import type { Status } from './useStatus'

export type Providers = {
  googleLinked: boolean
  oura: OuraStatus
  /** A demo account, which has data without a linked source. */
  mockData: boolean
}

/** Where health data comes from: Google Health, or Oura, which replaces it while connected. */
export function useProviders(token: string, { setBusy, setMessage, setError }: Status) {
  const [providers, setProviders] = useState<Providers>({
    googleLinked: false, oura: { available: false, connected: false }, mockData: false,
  })

  const { googleLinked, oura } = providers
  // Whether there's a source to sync from now: Oura can't sync while it needs reconnecting.
  const connected = oura.connected ? !oura.needs_reconnect : googleLinked

  /** Leaves for the provider's sign-in page, so it stays busy unless that fails. */
  async function connect(path: string, options: RequestInit, fallback: string) {
    setBusy(true)
    setError('')

    try {
      const result = await apiRequest<{ authorization_url: string }>(path, token, options)
      window.location.assign(result.authorization_url)
    } catch (caught) {
      setError(errorMessage(caught, fallback))
      setBusy(false)
    }
  }

  const connectGoogleHealth = () => connect('/providers/google-health/connect/', {}, 'Could not start Google Health sign in.')
  const connectOura = () => connect('/providers/oura/connect/', { method: 'POST' }, 'Could not start Oura sign in.')

  async function disconnectOura() {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await apiRequest('/providers/oura/', token, { method: 'DELETE' })
      setProviders(current => ({ ...current, oura: { available: current.oura.available, connected: false } }))
    } catch (caught) {
      setError(errorMessage(caught, 'Could not disconnect Oura.'))
    } finally {
      setBusy(false)
    }
  }

  return { ...providers, connected, setProviders, connectGoogleHealth, connectOura, disconnectOura }
}

export type ProviderLinks = ReturnType<typeof useProviders>
