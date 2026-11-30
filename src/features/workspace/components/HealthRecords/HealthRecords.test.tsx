import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import HealthRecords from '@/features/workspace/components/HealthRecords/HealthRecords'

describe('HealthRecords', () => {
  it('shows an empty state before the first sync', () => {
    render(<HealthRecords records={[]}/> )
    expect(screen.getByText(/sync to load your recent daily steps/i)).toBeInTheDocument()
  })

  it('renders the date, metric type, and returned value', () => {
    render(<HealthRecords records={[{ date: '2026-11-28', type: 'active-energy-burned', value: { calories: '250' } }]}/> )
    expect(screen.getByText('2026-11-28')).toBeInTheDocument()
    expect(screen.getByText('active energy burned')).toBeInTheDocument()
    expect(screen.getByText('{"calories":"250"}')).toBeInTheDocument()
  })
})
