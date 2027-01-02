import { useCallback, useRef, useState } from 'react'
import { HEALTH_HISTORY_DAYS, localHealthDate, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthDateRange } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthRecord } from '@/features/workspace/types'
import { apiRequest, errorMessage } from '@/shared/api/client'
import { AUTO_SYNC_MS } from '../autoSync'
import type { Status } from './useStatus'

/** Health records and syncing them. `onSynced` must keep the same identity between renders. */
export function useHealthSync(token: string, { setBusy, setMessage, setError }: Status, onSynced: () => void) {
  const [records, setRecords] = useState<HealthRecord[]>([])
  // Shared by every kind of sync: an automatic sync skips while another runs, and one you ask for waits its turn.
  const inFlight = useRef<Promise<unknown> | null>(null)
  const lastSync = useRef(0)

  const mergeRecords = useCallback((incoming: HealthRecord[]) => setRecords(current => {
    const merged = new Map(current.map(record => [record.type + record.date, record]))
    incoming.forEach(record => merged.set(record.type + record.date, record))
    return Array.from(merged.values())
  }), [])

  const loadRecords = useCallback(async () => {
    const end = localHealthDate(new Date())
    const start = shiftHealthDate(end, 1 - HEALTH_HISTORY_DAYS)
    const result = await apiRequest<{ results: HealthRecord[] }>(`/health-data/?start=${start}&end=${end}`, token)
    setRecords(result.results)
  }, [token])

  /** Runs one sync at a time. A quiet sync is skipped if another is running; any other waits for it first. */
  const runSync = useCallback(async (sync: () => Promise<void>, quiet: boolean) => {
    if (quiet && inFlight.current) return
    if (!quiet) setBusy(true)

    try {
      while (inFlight.current) await inFlight.current.catch(() => {})
      lastSync.current = Date.now()
      const run = sync()
      inFlight.current = run

      try {
        await run
      } finally {
        if (inFlight.current === run) inFlight.current = null
      }
    } finally {
      if (!quiet) setBusy(false)
    }
  }, [setBusy])

  /**
   * Loads stored records, syncing the given dates from Google Health or Oura first.
   * With no start, the server picks up from the last sync. A quiet sync shows no spinner, message or error.
   */
  const loadHealth = useCallback(async (range?: Partial<HealthDateRange>, { quiet = false } = {}) => {
    const load = async () => {
      // Loading stored records keeps the result of linking an account on screen.
      if (range && !quiet) {
        setError('')
        setMessage('')
      }

      try {
        if (range) {
          const result = await apiRequest<{ synced_records: number }>('/providers/google-health/sync/', token, {
            method: 'POST', body: JSON.stringify(range),
          })

          if (!quiet) setMessage(`Synced ${result.synced_records} daily health records.`)
        }

        await loadRecords()
        if (range) onSynced()
      } catch (caught) {
        if (!quiet) setError(errorMessage(caught, 'Could not sync health data.'))
      }
    }

    if (range) await runSync(load, quiet)
    else await load()
  }, [loadRecords, onSynced, runSync, setError, setMessage, token])

  /** Syncs the user's own data since their last sync, and always today and yesterday. Friends' data isn't synced here. */
  const syncRecent = useCallback((options?: { quiet?: boolean }) =>
    loadHealth({ end: localHealthDate(new Date()) }, options), [loadHealth])

  /** Syncs quietly if the app is on screen and hasn't synced in a while. */
  const syncIfDue = useCallback(() => {
    if (document.visibilityState !== 'visible' || Date.now() - lastSync.current < AUTO_SYNC_MS) return
    void syncRecent({ quiet: true })
  }, [syncRecent])

  return { records, mergeRecords, loadHealth, syncRecent, syncIfDue }
}
