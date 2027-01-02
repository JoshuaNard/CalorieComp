import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Preferences } from '../preferences'
import { goals } from '@/test/competition'
import { CompetitionSettings } from './CompetitionSettings'

const draft: Preferences = { ...goals, friends: ['maya'], share_progress: false, share_extended_progress: false }

function renderSettings(friends: { username: string }[], error = '') {
  const actions = { onChange: vi.fn(), onCancel: vi.fn(), onSave: vi.fn() }

  render(
    <CompetitionSettings
      open
      friends={friends}
      draft={draft}
      saving={false}
      error={error}
      {...actions}/>,
  )

  return actions
}

describe('CompetitionSettings', () => {
  it('reports each change along with the rest of the draft', () => {
    const { onChange, onSave } = renderSettings([{ username: 'maya' }])
    fireEvent.change(screen.getByLabelText('Steps (steps)'), { target: { value: '800' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, step_goal: 800 })
    fireEvent.click(screen.getByRole('checkbox', { name: /seven-day step total/ }))
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, share_progress: true })
    fireEvent.click(screen.getByRole('checkbox', { name: /calorie, workout, sleep/ }))
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, share_extended_progress: true })
    fireEvent.click(screen.getByRole('button', { name: 'Save competition' }))
    expect(onSave).toHaveBeenCalledOnce()
  })

  it('shows a failure, and how to add friends', () => {
    renderSettings([], 'Could not save')
    expect(screen.getByText('Could not save')).toBeInTheDocument()
    expect(screen.getByText(/Add friends using the Friends icon/)).toBeInTheDocument()
  })
})
