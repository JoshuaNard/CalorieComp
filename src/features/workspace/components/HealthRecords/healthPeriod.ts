export const HEALTH_HISTORY_DAYS = 90

export type HealthPeriod = { days: 7 | 30; page: number }
export type HealthDateRange = { start: string; end: string }

/** A date in the device's time zone, as YYYY-MM-DD. */
export function localHealthDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-')
}

export function shiftHealthDate(date: string, offset: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}

export function healthPeriodRange(today: string, period: HealthPeriod): HealthDateRange {
  const end = shiftHealthDate(today, -period.page * period.days)
  return { start: shiftHealthDate(end, 1 - period.days), end }
}
