import { LogOut } from 'lucide-react'
import Brand from '../../../shared/components/Brand'
import './WorkspaceHeader.css'

type Props = { username: string; onSignOut: () => void }

function WorkspaceHeader({ username, onSignOut }: Props) {
  return <header className="workspace-header"><Brand/><div className="header-user"><span className="user-avatar">{username.slice(0, 1).toUpperCase()}</span><strong>{username}</strong><button className="quiet-button" onClick={onSignOut}><LogOut size={16}/> Sign out</button></div></header>
}

export default WorkspaceHeader
