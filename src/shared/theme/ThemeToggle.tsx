import { Moon } from 'lucide-react'
import './ThemeToggle.css'

function ThemeToggle() {
  return <div className="theme-toggle" aria-label="Dark mode enabled"><Moon className="theme-icon active" size={15}/><span>Dark mode</span></div>
}

export default ThemeToggle
