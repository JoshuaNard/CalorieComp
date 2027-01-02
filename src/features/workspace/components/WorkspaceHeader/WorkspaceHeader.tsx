import { Avatar, Badge, Button } from 'antd'
import { ChevronDown, LogOut, UsersRound } from 'lucide-react'
import Brand from '@/shared/components/Brand/Brand'
import '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader.css'

type Props = {
  username: string
  displayName?: string
  incomingCount: number
  onOpenFriends: () => void
  onOpenProfile: () => void
  onSignOut: () => void
}

function WorkspaceHeader({ username, displayName, incomingCount, onOpenFriends, onOpenProfile, onSignOut }: Props) {
  const name = displayName || username
  return (
    <header className="workspace-header">
      <Brand/>

      <div className="header-user">
        <Badge
          count={incomingCount}
          size="small"
          offset={[-3, 3]}
        >
          <Button
            className="header-icon-button"
            type="text"
            aria-label={incomingCount ? `Friends, ${incomingCount} pending requests` : 'Friends'}
            title="Friends"
            icon={<UsersRound size={21}/>}
            onClick={onOpenFriends}/>
        </Badge>

        <Button
          className="header-icon-button"
          type="text"
          aria-label="Sign out"
          title="Sign out"
          icon={<LogOut size={19}/>}
          onClick={onSignOut}/>

        <button
          className="header-profile-button"
          type="button"
          aria-label="Edit profile"
          title={username}
          onClick={onOpenProfile}
        >
          <Avatar
            className="user-avatar"
            size={34}
            aria-hidden="true"
          >
            {name.slice(0, 1).toUpperCase()}
          </Avatar>

          <strong>{name}</strong>

          <ChevronDown
            className="header-profile-chevron"
            size={14}
            aria-hidden="true"/>
        </button>
      </div>
    </header>
  )
}

export default WorkspaceHeader
