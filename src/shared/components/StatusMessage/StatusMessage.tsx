import { Alert } from 'antd'
import '@/shared/components/StatusMessage/StatusMessage.css'

type Props = { kind: 'success' | 'error'; children: string }

function StatusMessage({ kind, children }: Props) {
  return (
    <Alert
      className="status-message"
      type={kind}
      role={kind === 'error' ? 'alert' : 'status'}
      title={children}
      showIcon={kind === 'success'}/>
  )
}

export default StatusMessage
