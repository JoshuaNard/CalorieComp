import { Modal } from 'antd'
import { FriendsSocial } from '@/features/workspace/components/FriendsSocial/FriendsSocial'
import type { Friends } from '../hooks/useFriends'
import { StatusMessages } from './StatusMessages'

type Props = {
  open: boolean
  token: string
  username: string
  friends: Friends
  onClose: () => void
}

export function FriendsDialog({ open, token, username, friends, onClose }: Props) {
  return (
    <Modal
      title="Friends"
      className="workspace-modal friends-social-modal"
      width={850}
      open={open}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      <StatusMessages message={friends.message} error={friends.error}/>

      <FriendsSocial
        token={token}
        username={username}
        friends={friends.friends}
        incoming={friends.requests.incoming}
        outgoing={friends.requests.outgoing}
        busy={friends.busy}
        onAdd={friends.sendRequest}
        onRespond={friends.respondToRequest}/>
    </Modal>
  )
}
