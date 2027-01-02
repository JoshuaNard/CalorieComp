import { useEffect, useState } from 'react'
import { localHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import { AUTO_SYNC_CHECK_MS } from '../autoSync'

/** The current day and the day being viewed, for display. Syncs read the date when they run, so they never use an old one. */
export function useToday() {
  const [today, setToday] = useState(() => localHealthDate(new Date()))
  const [date, setDate] = useState(today)

  // Move on to the new day when the app stays open past midnight, unless an older day is being viewed.
  useEffect(() => {
    const checkDay = () => {
      const now = localHealthDate(new Date())
      if (now === today) return
      setToday(now)
      setDate(current => current === today ? now : current)
    }

    const timer = setInterval(checkDay, AUTO_SYNC_CHECK_MS)
    document.addEventListener('visibilitychange', checkDay)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkDay)
    }
  }, [today])

  return { today, date, setDate }
}
