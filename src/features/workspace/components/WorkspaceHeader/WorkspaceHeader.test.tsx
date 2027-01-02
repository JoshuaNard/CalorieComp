import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspaceHeader } from '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader'

describe('WorkspaceHeader', () => {
  it('opens friends and personal profile, and signs out on request', () => {
    const onOpenFriends = vi.fn()
    const onOpenProfile = vi.fn()
    const onSignOut = vi.fn()
    render(<WorkspaceHeader
      username="jordan"
      incomingCount={1}
      onOpenFriends={onOpenFriends}
      onOpenProfile={onOpenProfile}
      onSignOut={onSignOut}/>)
    expect(screen.getByText('jordan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /friends, 1 pending requests/i }))
    fireEvent.click(screen.getByRole('button', { name: /edit profile/i }))
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }))
    expect(onOpenFriends).toHaveBeenCalledOnce()
    expect(onOpenProfile).toHaveBeenCalledOnce()
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
