import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import type { HealthPeriod } from '@/features/workspace/components/HealthRecords/healthPeriod'
import { describe, expect, it } from 'vitest'
import { HealthRecords } from '@/features/workspace/components/HealthRecords/HealthRecords'

function Dashboard({ records }: Pick<ComponentProps<typeof HealthRecords>, 'records'>) {
  const [period, setPeriod] = useState<HealthPeriod>({ days: 7, page: 0 })
  return (
    <HealthRecords
      records={records}
      endDate="2026-11-28"
      period={period}
      onPeriodChange={setPeriod}/>
  )
}

describe('HealthRecords', () => {
  it('shows an empty state before the first sync', () => {
    render(<Dashboard records={[]}/>)
    expect(screen.getByText(/sync to see your steps/i)).toBeInTheDocument()
  })

  it('switches metrics, selects a day, and shows values with readable units', () => {
    render(<Dashboard records={[
      { date: '2026-11-27', type: 'steps', value: { countSum: '8000' } },
      { date: '2026-11-28', type: 'steps', value: { countSum: '0' } },
      { date: '2026-11-27', type: 'distance', value: { millimetersSum: '3600000' } },
      { date: '2026-11-27', type: 'active-energy-burned', value: { kcalSum: 250 } },
      { date: '2026-11-27', type: 'sleep', value: { sessions: [
        { summary: { minutesAsleep: '380' } },
        { summary: { minutesAsleep: '25' } },
      ] } },
    ]}/>)

    expect(screen.getByRole('heading', { name: 'Steps trend' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Saturday, November 28: 0 steps/ })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: /Active energy .*Total/i }))
    expect(screen.getByRole('heading', { name: 'Active energy trend' })).toBeInTheDocument()
    const summary = screen.getByRole('group', { name: /daily summary for Friday, November 27/i })
    expect(within(summary).getByText('8,000 steps')).toBeInTheDocument()
    expect(within(summary).getByText('3.6 km')).toBeInTheDocument()
    expect(within(summary).getByText('250 kcal')).toBeInTheDocument()
    expect(within(summary).getByText('6h 45m')).toBeInTheDocument()

    const missingDay = screen.getByRole('button', { name: /Saturday, November 28: No data/ })
    fireEvent.click(missingDay)
    expect(missingDay).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('No data')).toBeInTheDocument()
  })

  it('includes earlier records in 30-day totals and pages back by week', () => {
    render(<Dashboard records={[
      { date: '2026-11-27', type: 'steps', value: { countSum: '8000' } },
      { date: '2026-11-20', type: 'steps', value: { countSum: '6000' } },
    ]}/>)

    expect(screen.getByRole('button', { name: /steps 8,000 total/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous period' }))
    expect(screen.getByRole('button', { name: /steps 6,000 total/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: '30 days' }))
    expect(screen.getByRole('button', { name: /steps 14,000 total/i })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Daily steps' })).getAllByRole('button')).toHaveLength(30)
    expect(screen.getByRole('button', { name: 'Next period' })).toBeDisabled()
  })

})
