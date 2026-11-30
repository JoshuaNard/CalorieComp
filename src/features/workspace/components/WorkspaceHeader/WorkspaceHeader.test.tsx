import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import WorkspaceHeader from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'

describe('WorkspaceHeader', () => {
  it('shows the signed-in username and signs out on request', () => {
    const onSignOut = vi.fn()
    render(<WorkspaceHeader username="jordan" onSignOut={onSignOut}/>)
    expect(screen.getByText('jordan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
