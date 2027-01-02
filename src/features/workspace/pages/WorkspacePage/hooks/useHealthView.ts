import { useState } from 'react'
import { healthPeriodRange } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'

function periodLabel(period: HealthPeriod) {
  return period.page ? 'Sync selected dates' : `Sync last ${period.days} days`
}

/** What the health overview shows, and the dates its sync button covers. Kept by the page so it survives switching tabs. */
export function useHealthView(today: string, date: string) {
  const [view, setView] = useState<'Day' | 'Trends'>('Day')
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
  const dayLabel = date === today ? 'Sync today' : 'Sync selected day'

  return {
    view,
    setView,
    period,
    setPeriod,
    syncRange: view === 'Day' ? { start: date, end: date } : healthPeriodRange(today, period),
    syncLabel: view === 'Day' ? dayLabel : periodLabel(period),
  }
}

export type HealthView = ReturnType<typeof useHealthView>
