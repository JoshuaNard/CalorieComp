import { useCallback, useEffect, useRef, useState } from 'react'
import { healthPeriodRange, localHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthDateRange } from '@/features/workspace/components/HealthRecords/healthPeriod'
import { disableWorkoutNotifications } from '@/features/workspace/components/WorkoutCheckIn/workoutNotifications'
import type { Account, OuraStatus } from '@/features/workspace/types'
import { ApiRequestError, apiRequest } from '@/shared/api/client'
import { useTheme } from '@/shared/theme/ThemeProvider/useTheme'
import { linkResult } from './linkResult'
import type { Providers } from './useProviders'

/** The functions must keep the same identity between renders, or the account loads again. */
type Options = {
  token: string
  onSignOut: () => void
  setError: (error: string) => void
  setProviders: (providers: Providers) => void
  loadFriends: () => Promise<void>
  loadHealth: (range?: HealthDateRange) => Promise<void>
}

/** Loads the account and everything the workspace needs to open. */
export function useAccount({ token, onSignOut, setError, setProviders, loadFriends, loadHealth }: Options) {
  const [account, setAccount] = useState<Account | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const { setPreference: setThemePreference } = useTheme()
  const importOnLoad = useRef(linkResult(window.location.search)?.linked ?? false)

  useEffect(() => {
    const result = linkResult(window.location.search)
    if (!result) return
    window.history.replaceState({}, '', window.location.pathname)
    if (result.error) setError(result.error)
  }, [setError])

  useEffect(() => {
    let active = true

    async function load() {
      const [me, google, oura] = await Promise.all([
        apiRequest<Account>('/auth/me/', token),
        apiRequest<{ connected: boolean; mock_data?: boolean }>('/providers/google-health/status/', token),
        apiRequest<OuraStatus>('/providers/oura/', token),
        loadFriends(),
      ])

      if (!active) return
      setAccount(me)
      if (me.theme) setThemePreference(me.theme)
      const linked = google.connected || oura.connected
      setProviders({ googleLinked: google.connected, oura, mockData: google.mock_data === true })
      if (!linked && !google.mock_data) return

      // This starts before the automatic sync sees the new providers, so the 30-day import goes first.
      const shouldImport = linked && importOnLoad.current
      importOnLoad.current = false
      void loadHealth(shouldImport ? healthPeriodRange(localHealthDate(new Date()), { days: 30, page: 0 }) : undefined)
    }

    load().catch(caught => {
      if (!active) return
      // Only a rejected sign-in signs you out; no signal or a server hiccup offers a retry instead.
      if (caught instanceof ApiRequestError && caught.status === 401) onSignOut()
      else setLoadFailed(true)
    })

    return () => {
      active = false
    }
  }, [token, onSignOut, loadFriends, loadHealth, loadAttempt, setProviders, setThemePreference])

  const retry = useCallback(() => {
    setLoadFailed(false)
    setLoadAttempt(attempt => attempt + 1)
  }, [])

  /** Signs out of this device even if the server can't be reached. */
  async function signOut() {
    await disableWorkoutNotifications(token).catch(() => {})
    await apiRequest('/auth/logout/', token, { method: 'POST' }).catch(() => {})
    onSignOut()
  }

  return { account, setAccount, loadFailed, retry, signOut }
}
