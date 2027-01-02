import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DailyHealth } from './DailyHealth'

it('shows active calories and heart rate for each recorded sleep period', () => {
  const date = '2026-12-14'
  render(<DailyHealth
    date={date}
    today={date}
    earliest="2026-09-16"
    username="demo"
    onDateChange={vi.fn()}
    records={[
      { date, type: 'total-calories', source: 'mock', value: { kcalSum: 300, basalKcal: 100 } },
      { date, type: 'active-energy-burned', value: { kcalSum: 150 } },
      { date, type: 'sleep', value: { sessions: [{
        interval: { startTime: '2026-12-13T23:00:00Z', endTime: '2026-12-14T02:00:00Z' },
        metadata: { mainSleep: true },
        summary: { minutesAsleep: '180' },
        stages: [
          { type: 'DEEP', startTime: '2026-12-13T23:00:00Z', endTime: '2026-12-14T00:00:00Z', averageHeartRate: 53, heartRateSampleCount: 29 },
          { type: 'REM', startTime: '2026-12-14T00:00:00Z', endTime: '2026-12-14T01:00:00Z' },
          { type: 'DEEP', startTime: '2026-12-14T01:00:00Z', endTime: '2026-12-14T02:00:00Z', averageHeartRate: 63, heartRateSampleCount: 10 },
        ],
      }] } },
    ]} />)
  // Active calories only: the 300 kcal total with its resting burn isn't counted.
  expect(screen.getByText('150')).toBeInTheDocument()
  expect(screen.getByText('550 kcal to goal')).toBeInTheDocument()
  expect(screen.queryByText('300')).not.toBeInTheDocument()
  expect(screen.queryByText(/basal/i)).not.toBeInTheDocument()
  expect(screen.getByText('100%')).toBeInTheDocument()
  expect(screen.getByText('Bedtime')).toBeInTheDocument()
  expect(screen.getByText('Wake time')).toBeInTheDocument()
  expect(screen.getByText('Avg while asleep').nextElementSibling).toHaveTextContent('56 bpm')
  const totals = screen.getByLabelText('Sleep stage totals and average heart rates')
  expect(totals).toHaveTextContent(/Deep.*2h 0m.*Avg 56 bpm/)
  expect(totals).toHaveTextContent(/REM.*1h 0m.*No heart-rate reading/)
  const timeline = within(screen.getByRole('group', { name: 'Sleep timeline' }))
  const [deep] = timeline.getAllByRole('button', { name: /^Deep/ })
  const rem = timeline.getByRole('button', { name: /^REM/ })
  const detail = document.getElementById(deep.getAttribute('aria-controls')!)!
  fireEvent.focus(deep)
  expect(detail).toHaveTextContent('53 bpm')
  fireEvent.click(rem)
  expect(rem).toHaveAttribute('aria-pressed', 'true')
  expect(detail).toHaveTextContent('No heart-rate reading')
  fireEvent.focus(deep)
  expect(detail).toHaveTextContent('53 bpm')
  fireEvent.pointerLeave(screen.getByRole('group', { name: 'Sleep timeline' }))
  expect(detail).toHaveTextContent('No heart-rate reading')
  fireEvent.keyDown(rem, { key: 'Escape' })
  expect(detail).toHaveTextContent('Choose a sleep period')

})

it('does not show Google\'s resting-calorie estimate as calories burned', () => {
  const date = '2026-12-24'
  render(<DailyHealth
    date={date}
    today={date}
    earliest="2026-09-16"
    username="no-tracker"
    onDateChange={vi.fn()}
    records={[{ date, type: 'total-calories', value: { kcalSum: 1849.65 } }]} />)
  expect(screen.queryByText(/1,849/)).not.toBeInTheDocument()
  expect(screen.getByText('No active calories recorded for this day.')).toBeInTheDocument()
  expect(screen.getByText('—')).toBeInTheDocument()
})
