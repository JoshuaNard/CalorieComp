import { Avatar, Button, Input } from 'antd'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { FriendRequest, FriendSummary } from '@/features/workspace/types'
import '@/features/workspace/components/FriendsPanel/FriendsPanel.css'

type Props = {
  friends: FriendSummary[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
  busy?: boolean
  onAdd: (username: string) => Promise<void>
  onRespond: (requestId: number, action: 'accept' | 'decline') => Promise<void>
}

function FriendsPanel({ friends, incoming, outgoing, busy = false, onAdd, onRespond }: Props) {
  const [username, setUsername] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()

    try {
      await onAdd(username)
      setUsername('')
    } catch {
      // The parent owns the visible error message and can leave the field for correction.
    }
  }

  return (
    <section className="friends-panel" aria-label="Friend management">
      <form className="friend-form" onSubmit={submit}>
        <Input
          aria-label="Friend username"
          placeholder="Enter a username"
          value={username}
          onChange={event => setUsername(event.target.value)}
          required />

        <Button htmlType="submit" disabled={busy}>Add friend</Button>
      </form>

      {incoming.length > 0 && (
        <div className="friend-group">
          <h3>Requests for you</h3>

          {incoming.map(item => (
            <div className="friend-row" key={item.id}>
              <Avatar size={32} aria-hidden="true">{item.username.slice(0, 1).toUpperCase()}</Avatar>
              <strong>{item.username}</strong>

              <Button
                size="small"
                disabled={busy}
                onClick={() => onRespond(item.id, 'accept')}
              >
                Accept
              </Button>

              <Button
                type="text"
                size="small"
                disabled={busy}
                onClick={() => onRespond(item.id, 'decline')}
              >
                Decline
              </Button>
            </div>
          ))}
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="friend-group">
          <h3>Sent requests</h3>

          {outgoing.map(item => (
            <div className="friend-row" key={item.id}>
              <Avatar size={32} aria-hidden="true">{item.username.slice(0, 1).toUpperCase()}</Avatar>
              <strong>{item.username}</strong>
              <small>Waiting for response</small>
            </div>
          ))}
        </div>
      )}

      <div className="friend-group">
        <h3>Your friends ({friends.length})</h3>

        {friends.length ? friends.map(item => (
          <div className="friend-row" key={item.username}>
            <Avatar size={32} aria-hidden="true">{item.username.slice(0, 1).toUpperCase()}</Avatar><strong>{item.username}</strong>
          </div>
        )) : <span className="empty-friends">No friends yet.</span>}
      </div>
    </section>
  )
}

export default FriendsPanel
