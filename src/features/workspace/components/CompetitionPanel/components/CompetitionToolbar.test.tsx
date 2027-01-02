import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompetitionToolbar } from './CompetitionToolbar'

function renderToolbar(canSync: boolean, disabled = false) {
  const actions = { onRefresh: vi.fn(), onOpenSettings: vi.fn(), onCustomize: vi.fn() }

  render(
    <CompetitionToolbar
      start="2026-12-13"
      end="2026-12-19"
      mockData
      disabled={disabled}
      canSync={canSync}
      {...actions}
    >
      <button type="button">Check in</button>
    </CompetitionToolbar>,
  )

  return actions
}

describe('CompetitionToolbar', () => {
  it('shows the dates and runs each action', () => {
    const { onRefresh, onOpenSettings, onCustomize } = renderToolbar(true)
    expect(screen.getByText(/Last 7 days/)).toHaveTextContent('Last 7 days · Sample data · Dec 13 – Dec 19')
    expect(screen.getByRole('button', { name: 'Check in' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sync your data' }))
    expect(onRefresh).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Goals & friends' }))
    expect(onOpenSettings).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Customize competition' }))
    expect(onCustomize).toHaveBeenCalledOnce()
  })

  it('only refreshes when there is nothing to sync, and can be disabled', () => {
    renderToolbar(false, true)
    expect(screen.getByRole('button', { name: 'Refresh competition' })).toBeDisabled()
  })
})
