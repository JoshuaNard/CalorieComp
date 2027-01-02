import { Button, Card, Segmented } from 'antd'
import { ChevronLeft, ChevronRight, Flame, Footprints, Moon, Route } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { HEALTH_HISTORY_DAYS, healthPeriodRange, shiftHealthDate } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import type { HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/components/HealthRecords/HealthRecords.css'

const metrics = [
  { type: 'steps', label: 'Steps', unit: 'steps', average: 'Daily average', color: 'blue', icon: Footprints },
  { type: 'distance', label: 'Distance', unit: 'km', average: 'Daily average', color: 'teal', icon: Route },
  { type: 'active-energy-burned', label: 'Active energy', unit: 'kcal', average: 'Daily average', color: 'coral', icon: Flame },
  { type: 'sleep', label: 'Sleep', unit: 'hr', average: 'Nightly average', color: 'violet', icon: Moon },
] as const

type Metric = (typeof metrics)[number]
type MetricType = Metric['type']
type DailyValues = Partial<Record<MetricType, number>>
type Props = {
  records: HealthRecord[]
  period: HealthPeriod
  onPeriodChange: (period: HealthPeriod) => void
  endDate: string
}

const dayName = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const axisNumbers = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })

function numberFrom(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

function readValue(record: HealthRecord): number | undefined {
  const { value } = record

  switch (record.type) {
    case 'steps': return numberFrom(value.countSum ?? value.count)

    case 'distance': {
      const millimeters = numberFrom(value.millimetersSum)
      return millimeters === undefined ? undefined : millimeters / 1_000_000
    }

    case 'active-energy-burned': return numberFrom(value.kcalSum ?? value.calories)

    case 'sleep': {
      if (!Array.isArray(value.sessions)) return undefined

      const minutes = value.sessions.flatMap(session => {
        const duration = numberFrom(session?.summary?.minutesAsleep)
        return duration === undefined ? [] : [duration]
      })

      return minutes.length ? minutes.reduce((sum, duration) => sum + duration, 0) / 60 : undefined
    }
  }
}

function formatValue(value: number, metric: Metric) {
  if (metric.type !== 'sleep') return `${numbers.format(metric.type === 'distance' ? value : Math.round(value))} ${metric.unit}`
  const minutes = Math.round(value * 60)
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function axisStep(max: number) {
  if (max <= 0) return 1
  const interval = max / 4
  const magnitude = 10 ** Math.floor(Math.log10(interval))
  const multiple = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(candidate => candidate * magnitude >= interval) ?? 10
  return multiple * magnitude
}

function HealthRecords({ records, endDate, period, onPeriodChange }: Props) {
  const [selectedMetric, setSelectedMetric] = useState<MetricType>()
  const [selectedDate, setSelectedDate] = useState<string>()
  const plotScroller = useRef<HTMLDivElement>(null)
  const valuesByDate = new Map<string, DailyValues>()

  for (const record of records) {
    const metric = metrics.find(item => item.type === record.type)
    const value = readValue(record)
    if (!metric || value === undefined) continue
    const values = valuesByDate.get(record.date) ?? {}
    values[metric.type] = value
    valuesByDate.set(record.date, values)
  }

  const { start } = healthPeriodRange(endDate, period)

  const days = Array.from({ length: period.days }, (_, index) => {
    const key = shiftHealthDate(start, index)
    return { date: new Date(`${key}T00:00:00Z`), key, values: valuesByDate.get(key) ?? {} }
  })

  const availableMetric = metrics.find(item => days.some(day => day.values[item.type] !== undefined))
  const metric = metrics.find(item => item.type === selectedMetric) ?? availableMetric ?? metrics[0]

  const selected = days.find(day => day.key === selectedDate)
    ?? [...days].reverse().find(day => day.values[metric.type] !== undefined)
    ?? days[days.length - 1]

  const selectedIndex = days.indexOf(selected)
  const selectedValue = selected.values[metric.type]
  const step = axisStep(Math.max(...days.map(day => day.values[metric.type] ?? 0)))
  const ceiling = step * 4

  const selectedMetricValues = days.flatMap(day => {
    const value = day.values[metric.type]
    return value === undefined ? [] : [value]
  })

  const selectedAverage = selectedMetricValues.length
    ? selectedMetricValues.reduce((sum, value) => sum + value, 0) / selectedMetricValues.length
    : undefined

  const rangeLabel = `${shortDate.format(days[0].date)} – ${shortDate.format(days[days.length - 1].date)}`

  useEffect(() => {
    const scroller = plotScroller.current
    const selectedDay = scroller?.querySelector<HTMLElement>('[aria-pressed="true"]')

    if (scroller && selectedDay && scroller.scrollWidth > scroller.clientWidth) {
      scroller.scrollLeft = selectedDay.offsetLeft - (scroller.clientWidth - selectedDay.offsetWidth) / 2
    }
  }, [selected.key, period.days, availableMetric])

  return (
    <section className="health-dashboard" aria-labelledby="health-records-title">
      <div className="health-dashboard-heading">
        <h2 id="health-records-title">Health trends</h2>

        <Segmented<HealthPeriod['days']>
          aria-label="Health history range"
          options={[{ label: 'Week', value: 7 }, { label: '30 days', value: 30 }]}
          value={period.days}
          onChange={days => onPeriodChange({ days, page: 0 })}/>
      </div>

      <div className="health-period-navigation">
        <Button
          type="text"
          size="small"
          icon={<ChevronLeft size={17} />}
          aria-label="Previous period"
          disabled={(period.page + 2) * period.days > HEALTH_HISTORY_DAYS}
          onClick={() => onPeriodChange({ ...period, page: period.page + 1 })}/>

        <span aria-live="polite">{rangeLabel}</span>

        <Button
          type="text"
          size="small"
          icon={<ChevronRight size={17} />}
          aria-label="Next period"
          disabled={period.page === 0}
          onClick={() => onPeriodChange({ ...period, page: period.page - 1 })}/>
      </div>

      {!availableMetric ? (
        <Card className="feature-card">
          <h3>No health records for this period</h3>
          <p>Sync to see your steps, distance, active energy, and sleep for these dates.</p>
        </Card>
      ) : (
        <>
          <div
            className="health-metrics"
            role="group"
            aria-label="Choose a health metric"
          >
            {metrics.map(item => {
              const values = days.flatMap(day => {
                const value = day.values[item.type]
                return value === undefined ? [] : [value]
              })

              const total = values.length ? values.reduce((sum, value) => sum + value, 0) : undefined
              const max = Math.max(1, ...values)
              const Icon = item.icon
              return (
                <Button
                  key={item.type}
                  type="text"
                  className={`health-metric health-color-${item.color}`}
                  aria-pressed={metric.type === item.type}
                  onClick={() => { setSelectedMetric(item.type); setSelectedDate(undefined) }}
                >
                  <span className="health-metric-label"><Icon size={17} aria-hidden="true" />{item.label}</span>
                  <strong>{total === undefined ? '—' : item.type === 'steps' ? numbers.format(total) : formatValue(total, item)}</strong>

                  <span className="health-metric-average">
                    {total === undefined ? 'No data' : `Total · ${values.length}/${period.days} days recorded`}
                  </span>

                  <span className="health-mini-chart" aria-hidden="true">
                    {days.map(day => {
                      const value = day.values[item.type]
                      return (
                        <i
                          key={day.key}
                          data-missing={value === undefined}
                          style={{ '--mini-height': `${(value ?? 0) / max * 100}%` } as CSSProperties}/>
                      )
                    })}
                  </span>
                </Button>
              )
            })}
          </div>

          <Card className={`health-chart health-color-${metric.color}`}>
            <div className="health-chart-heading">
              <div>
                <h3>{metric.label} trend</h3>
                <span>{metric.average}: {selectedAverage === undefined ? '—' : formatValue(selectedAverage, metric)}</span>
              </div>

              <div className="health-chart-selection">
                <div className="health-chart-reading" aria-live="polite">
                  <strong>{selectedValue === undefined ? 'No data' : formatValue(selectedValue, metric)}</strong>
                  <span>{fullDate.format(selected.date)}</span>
                </div>

                <div className="health-chart-day-navigation">
                  <Button
                    type="text"
                    size="small"
                    icon={<ChevronLeft size={16} />}
                    aria-label="Previous day"
                    disabled={selectedIndex === 0}
                    onClick={() => setSelectedDate(days[selectedIndex - 1].key)}/>

                  <Button
                    type="text"
                    size="small"
                    icon={<ChevronRight size={16} />}
                    aria-label="Next day"
                    disabled={selectedIndex === days.length - 1}
                    onClick={() => setSelectedDate(days[selectedIndex + 1].key)}/>
                </div>
              </div>
            </div>

            <div
              className="health-chart-grid"
              role="group"
              aria-label={`Daily ${metric.label.toLowerCase()}`}
            >
              <div className="health-chart-axis" aria-hidden="true">
                {[4, 3, 2, 1, 0].map(tick => (
                  <span key={tick} style={{ bottom: `${tick * 25}%` }}>{axisNumbers.format(step * tick)}</span>
                ))}
              </div>

              <div ref={plotScroller} className="health-chart-scroller">
                <div className={`health-chart-plot${period.days === 30 ? ' health-chart-plot-month' : ''}`}>
                  <div className="health-chart-gridlines" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map(tick => <div key={tick} style={{ bottom: `${tick * 25}%` }} />)}
                  </div>

                  <div className="health-chart-days">
                    {days.map((day, index) => {
                      const value = day.values[metric.type]
                      const description = value === undefined ? 'No data' : formatValue(value, metric)
                      return (
                        <button
                          key={day.key}
                          type="button"
                          className="health-chart-day"
                          aria-pressed={day.key === selected.key}
                          aria-label={`${fullDate.format(day.date)}: ${description}`}
                          onClick={() => setSelectedDate(day.key)}
                        >
                          <span className="health-chart-track" aria-hidden="true">
                            <span
                              className={`health-chart-bar${value === undefined ? ' health-chart-missing' : ''}`}
                              style={{ '--bar-height': value === undefined ? '0%' : `${value / ceiling * 100}%` } as CSSProperties}/>
                          </span>

                          <span className="health-chart-day-label" aria-hidden="true">
                            {period.days === 7 ? dayName.format(day.date) : index % 5 === 0 || index === days.length - 1 ? day.date.getUTCDate() : ''}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div
              className="health-day-summary"
              role="group"
              aria-label={`Daily summary for ${fullDate.format(selected.date)}`}
            >
              {metrics.map(item => {
                const value = selected.values[item.type]
                return (
                  <div key={item.type}>
                    <span>{item.label}</span>
                    <strong>{value === undefined ? '—' : formatValue(value, item)}</strong>
                  </div>
                )
              })}
            </div>
          </Card>
        </>
      )}
    </section>
  )
}

export default HealthRecords
