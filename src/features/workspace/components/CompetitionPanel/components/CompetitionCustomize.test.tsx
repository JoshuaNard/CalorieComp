import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CompetitionView } from '../competitionGoals'
import { CompetitionCustomize } from './CompetitionCustomize'

const view: CompetitionView = { sections: ['summary', 'feed', 'goals'], feed_scope: 'friends', metric: 'overall' }

describe('CompetitionCustomize', () => {
  it('saves the chosen sections in order, with hidden ones left out', () => {
    const onSave = vi.fn()

    render(
      <CompetitionCustomize
        open
        view={view}
        saving={false}
        error=""
        onCancel={vi.fn()}
        onSave={onSave}/>,
    )

    expect(screen.getByRole('switch', { name: 'Show Leaderboard' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('switch', { name: 'Show Workout feed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move Your goals up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move Your goals up' }))
    fireEvent.click(screen.getByText('Competitors only'))
    fireEvent.click(screen.getByRole('button', { name: 'Save layout' }))
    expect(onSave).toHaveBeenCalledWith({ sections: ['goals', 'summary'], feed_scope: 'competitors', metric: 'overall' })
  })
})
