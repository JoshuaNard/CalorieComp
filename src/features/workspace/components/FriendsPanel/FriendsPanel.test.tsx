import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FriendsPanel } from '@/features/workspace/components/FriendsPanel/FriendsPanel'

describe('FriendsPanel', () => {
  it('submits a username as a friend request', () => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    render(<FriendsPanel
      friends={[]}
      incoming={[]}
      outgoing={[]}
      onAdd={onAdd}
      onRespond={vi.fn().mockResolvedValue(undefined)}/> )
    fireEvent.change(screen.getByRole('textbox', { name: 'Friend username' }), { target: { value: 'maya' } })
    fireEvent.click(screen.getByRole('button', { name: /add friend/i }))
    expect(onAdd).toHaveBeenCalledWith('maya')
  })

  it('offers accept and decline to incoming request recipients', () => {
    const onRespond = vi.fn().mockResolvedValue(undefined)
    render(<FriendsPanel
      friends={[]}
      incoming={[{ id: 8, username: 'maya' }]}
      outgoing={[]}
      onAdd={vi.fn().mockResolvedValue(undefined)}
      onRespond={onRespond}/> )
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(onRespond).toHaveBeenNthCalledWith(1, 8, 'accept')
    expect(onRespond).toHaveBeenNthCalledWith(2, 8, 'decline')
  })

  it('renders current friends and pending outgoing requests', () => {
    render(<FriendsPanel
      friends={[{ username: 'alex' }]}
      incoming={[]}
      outgoing={[{ id: 4, username: 'sam' }]}
      onAdd={vi.fn().mockResolvedValue(undefined)}
      onRespond={vi.fn().mockResolvedValue(undefined)} />)
    expect(screen.getByText('alex')).toBeInTheDocument()
    expect(screen.getByText('sam')).toBeInTheDocument()
    expect(screen.getByText('Waiting for response')).toBeInTheDocument()
  })
})
