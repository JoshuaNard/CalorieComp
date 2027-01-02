import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockApi } from '@/test/api'
import type { Friends } from '../hooks/useFriends'
import { FriendsDialog } from './FriendsDialog'

const friends: Friends = {
  friends: [{ username: 'maya' }],
  requests: { incoming: [], outgoing: [] },
  busy: false,
  message: 'Friend added.',
  error: '',
  loadFriends: vi.fn(),
  refreshFriends: vi.fn(),
  sendRequest: vi.fn(),
  respondToRequest: vi.fn(),
}

function renderDialog(open: boolean) {
  const onClose = vi.fn()
  mockApi({ 'GET /friends/activity/': { share_activity: false, friends: [{ username: 'maya', sharing: false }], workouts: [] } })

  render(
    <FriendsDialog
      open={open}
      token="token"
      username="jordan"
      friends={friends}
      onClose={onClose}/>,
  )

  return onClose
}

describe('FriendsDialog', () => {
  it('shows friends and the result of the last action, and closes', async () => {
    const onClose = renderDialog(true)
    expect(await screen.findByText('maya')).toBeInTheDocument()
    expect(screen.getByText('Friend added.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('shows nothing while closed', () => {
    renderDialog(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
