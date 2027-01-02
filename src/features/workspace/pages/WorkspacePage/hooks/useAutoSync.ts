import { useEffect } from 'react'
import { AUTO_SYNC_CHECK_MS } from '../autoSync'

/** Checks for a due sync on opening the app, then regularly while it's open, and on coming back to it. */
export function useAutoSync(enabled: boolean, syncIfDue: () => void) {
  useEffect(() => {
    if (!enabled) return
    syncIfDue()
    const timer = setInterval(syncIfDue, AUTO_SYNC_CHECK_MS)
    document.addEventListener('visibilitychange', syncIfDue)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', syncIfDue)
    }
  }, [enabled, syncIfDue])
}
