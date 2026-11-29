import { useState } from 'react'
import type { FormEvent } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { Badge } from '../../../components/ui/badge'
import { Button } from '../../../components/ui/button'
import { Card, CardContent } from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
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

  return <Card className="feature-card friends-card" aria-labelledby="friends-title">
    <CardContent className="friends-card-content">
    <div className="feature-icon friends-icon"><Users size={20}/></div>
    <div className="feature-body"><span className="card-kicker">YOUR COMMUNITY</span><h2 id="friends-title">Friends</h2><p>Add someone by their username. They’ll need to accept before they appear in your friends list.</p>
      <form className="friend-form" onSubmit={submit}>
        <Input aria-label="Friend username" placeholder="Enter a username" value={username} onChange={event => setUsername(event.target.value)} required />
        <Button type="submit" disabled={busy}><UserPlus size={15}/> Add friend</Button>
      </form>
      {incoming.length > 0 && <div className="friend-group"><h3>Requests for you</h3>{incoming.map(item => <div className="friend-row" key={item.id}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong>
        <Button className="friend-action" variant="secondary" size="sm" disabled={busy} onClick={() => onRespond(item.id, 'accept')}>Accept</Button>
        <Button className="friend-action" variant="ghost" size="sm" disabled={busy} onClick={() => onRespond(item.id, 'decline')}>Decline</Button>
      </div>)}</div>}
      {outgoing.length > 0 && <div className="friend-group"><h3>Sent requests</h3>{outgoing.map(item => <div className="friend-row" key={item.id}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong><small>Waiting for response</small>
      </div>)}</div>}
      <div className="friend-group"><h3>Friends <span>{friends.length}</span></h3>{friends.length ? friends.map(item => <div className="friend-row" key={item.username}>
        <span className="friend-avatar">{item.username.slice(0, 1).toUpperCase()}</span><strong>{item.username}</strong><Badge variant="success">Connected</Badge>
      </div>) : <div className="empty-friends">Your accepted friends will show up here.</div>}</div>
    </div>
    </CardContent>
  </Card>
}

export default FriendsPanel
