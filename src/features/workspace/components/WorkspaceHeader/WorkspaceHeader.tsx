import { Avatar, Button } from 'antd'
import { LogOut } from 'lucide-react'
import Brand from '@/shared/components/Brand/Brand'
import '@/features/workspace/components/WorkspaceHeader/WorkspaceHeader.css'

type Props = { username: string; onSignOut: () => void }

function WorkspaceHeader({ username, onSignOut }: Props) {
  return <header className="workspace-header"><Brand/><div className="header-user"><Avatar className="user-avatar" size={31} aria-hidden="true">{username.slice(0, 1).toUpperCase()}</Avatar><strong>{username}</strong><Button className="quiet-button" type="text" size="small" onClick={onSignOut}><LogOut size={15}/> <span>Sign out</span></Button></div></header>
}

export default WorkspaceHeader
