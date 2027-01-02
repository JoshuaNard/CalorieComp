import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LoadFailed } from './LoadFailed'

describe('LoadFailed', () => {
  it('offers to try again or sign out', () => {
    const onRetry = vi.fn()
    const onSignOut = vi.fn()
    render(<LoadFailed onRetry={onRetry} onSignOut={onSignOut}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
