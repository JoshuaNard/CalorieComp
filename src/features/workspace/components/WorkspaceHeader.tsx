import { LogOut } from 'lucide-react'
import Brand from '../../../shared/components/Brand'
import { Button } from '../../../components/ui/button'
import ThemeToggle from '../../../shared/theme/ThemeToggle'
import './WorkspaceHeader.css'

type Props = { username: string; onSignOut: () => void }

function WorkspaceHeader({ username, onSignOut }: Props) {
  return <header className="workspace-header"><Brand/><div className="header-user"><ThemeToggle/><span className="user-avatar">{username.slice(0, 1).toUpperCase()}</span><strong>{username}</strong><Button className="quiet-button" variant="ghost" size="sm" onClick={onSignOut}><LogOut size={15}/> <span>Sign out</span></Button></div></header>
}

export default WorkspaceHeader
