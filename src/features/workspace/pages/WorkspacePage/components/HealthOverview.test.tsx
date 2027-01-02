import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { HealthView } from '../hooks/useHealthView'
import { HealthOverview } from './HealthOverview'

const today = '2026-12-14'
const records = [{ date: today, type: 'steps', value: { countSum: '3000' } }]

function renderOverview(view: HealthView['view'], onSync?: () => void) {
  const healthView: HealthView = {
    view,
    setView: vi.fn(),
    period: { days: 7, page: 0 },
    setPeriod: vi.fn(),
    syncRange: { start: today, end: today },
    syncLabel: 'Sync today',
  }

  render(
    <HealthOverview
      username="jordan"
      records={records}
      today={today}
      date={today}
      healthView={healthView}
      busy={false}
      onDateChange={vi.fn()}
      onSync={onSync}/>,
  )

  return healthView
}

describe('HealthOverview', () => {
  it('shows the day, syncs and switches to trends', () => {
    const onSync = vi.fn()
    const healthView = renderOverview('Day', onSync)
    expect(screen.getByText('3,000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sync today' }))
    expect(onSync).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByText('Trends'))
    expect(healthView.setView).toHaveBeenCalledWith('Trends')
  })

  it('shows trends, with no sync button when there is no source', () => {
    renderOverview('Trends')
    expect(screen.getByRole('heading', { name: 'Steps trend' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sync today' })).not.toBeInTheDocument()
  })
})
