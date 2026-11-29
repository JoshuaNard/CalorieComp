import { useState } from 'react'
import type { FormEvent } from 'react'
import { UserPlus, Users } from 'lucide-react'
import type { FriendRequest, FriendSummary } from '../types'
import './FriendsPanel.css'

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

  return <section className="feature-card friends-card" aria-labelledby="friends-title">
    <div className="feature-icon friends-icon"><Users size={20}/></div>
    <div className="feature-body"><span className="card-kicker">YOUR COMMUNITY</span><h2 id="friends-title">Friends</h2><p>Add someone by their username. They’ll need to accept before they appear in your friends list.</p>
      <form className="friend-form" onSubmit={submit}>
        <input aria-label="Friend username" placeholder="Enter a username" value={username} onChange={event => setUsername(event.target.value)} required />
        <button className="primary-button" type="submit" disabled={busy}><UserPlus size={15}/> Add friend</button>
      </form>
      {incoming.length > 0 && <div className="friend-group"><h3>Requests for you</h3>{incoming.map(item => <div className="friend-row" key={item.id}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong>
        <button className="text-action" disabled={busy} onClick={() => onRespond(item.id, 'accept')}>Accept</button>
        <button className="text-action muted-action" disabled={busy} onClick={() => onRespond(item.id, 'decline')}>Decline</button>
      </div>)}</div>}
      {outgoing.length > 0 && <div className="friend-group"><h3>Sent requests</h3>{outgoing.map(item => <div className="friend-row" key={item.id}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong><small>Waiting for response</small>
      </div>)}</div>}
      <div className="friend-group"><h3>Friends <span>{friends.length}</span></h3>{friends.length ? friends.map(item => <div className="friend-row" key={item.username}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong><span className="friend-status">Connected</span>
      </div>) : <div className="empty-friends">Your accepted friends will show up here.</div>}</div>
    </div>
  </section>
}

export default FriendsPanel
