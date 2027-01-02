import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { goals, participant } from '@/test/competition'
import { YourGoals } from './YourGoals'

describe('YourGoals', () => {
  it('shows a card for each goal, and selects or edits them', () => {
    const onSelect = vi.fn()
    const onEdit = vi.fn()

    render(
      <YourGoals
        you={participant('alex', { is_you: true, steps: 350 })}
        goals={goals}
        selected="steps"
        onSelect={onSelect}
        onEdit={onEdit}/>,
    )

    expect(screen.getAllByText(/^Goal /)).toHaveLength(5)
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('50%')
    fireEvent.click(screen.getByRole('button', { name: /^Rest/ }))
    expect(onSelect).toHaveBeenCalledWith('sleep')
    fireEvent.click(screen.getByRole('button', { name: 'Edit targets' }))
    expect(onEdit).toHaveBeenCalledOnce()
  })
})
