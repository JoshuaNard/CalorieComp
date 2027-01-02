import { Button, Segmented } from 'antd'
import { DailyHealth } from '@/features/workspace/components/DailyHealth/DailyHealth'
import { HealthRecords } from '@/features/workspace/components/HealthRecords/HealthRecords'
import { HEALTH_HISTORY_DAYS, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthRecord } from '@/features/workspace/types'
import type { HealthView } from '../hooks/useHealthView'

type Props = {
  username: string
  records: HealthRecord[]
  today: string
  date: string
  healthView: HealthView
  busy: boolean
  onDateChange: (date: string) => void
  /** Left out when there is no source to sync from. */
  onSync?: () => void
}

export function HealthOverview({ username, records, today, date, healthView, busy, onDateChange, onSync }: Props) {
  const { view, setView, period, setPeriod, syncLabel } = healthView

  return (
    <section className="workspace-health-section" aria-labelledby="workspace-health-title">
      <div className="workspace-overview-heading">
        <h2 id="workspace-health-title">Health overview</h2>

        <div className="workspace-health-actions">
          {onSync && <Button disabled={busy} onClick={onSync}>{syncLabel}</Button>}

          <Segmented<'Day' | 'Trends'>
            aria-label="Health view"
            options={['Day', 'Trends']}
            value={view}
            onChange={setView}/>
        </div>
      </div>

      <div className="workspace-health">
        {view === 'Day' ? (
          <DailyHealth
            key={username}
            records={records}
            date={date}
            today={today}
            username={username}
            earliest={shiftHealthDate(today, 1 - HEALTH_HISTORY_DAYS)}
            onDateChange={onDateChange}/>
        ) : (
          <HealthRecords
            records={records}
            endDate={today}
            period={period}
            onPeriodChange={setPeriod}/>
        )}
      </div>

      <p className="privacy-note">
        Choose which goal totals and workout summaries you share with accepted friends in your competition and Friends settings.
      </p>
    </section>
  )
}
