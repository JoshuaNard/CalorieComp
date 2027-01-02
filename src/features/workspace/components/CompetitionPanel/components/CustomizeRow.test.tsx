import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CustomizeRow } from './CustomizeRow'

function renderRow(first: boolean, last: boolean) {
  const actions = { onToggle: vi.fn(), onMove: vi.fn() }

  render(
    <CustomizeRow
      sectionKey="feed"
      visible
      first={first}
      last={last}
      {...actions}/>,
  )

  return actions
}

describe('CustomizeRow', () => {
  it('hides and moves its section', () => {
    const { onToggle, onMove } = renderRow(false, false)
    fireEvent.click(screen.getByRole('switch', { name: 'Show Workout feed' }))
    expect(onToggle.mock.calls[0][0]).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Move Workout feed up' }))
    expect(onMove).toHaveBeenLastCalledWith(-1)
    fireEvent.click(screen.getByRole('button', { name: 'Move Workout feed down' }))
    expect(onMove).toHaveBeenLastCalledWith(1)
  })

  it('cannot move past either end', () => {
    renderRow(true, true)
    expect(screen.getByRole('button', { name: 'Move Workout feed up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Workout feed down' })).toBeDisabled()
  })
})
