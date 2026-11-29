import { Check } from 'lucide-react'
import './StatusMessage.css'

type Props = { kind: 'success' | 'error'; children: string }

function StatusMessage({ kind, children }: Props) {
  return <div className={`status-message ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
    {kind === 'success' && <Check size={16}/>}<span>{children}</span>
  </div>
}

export default StatusMessage
