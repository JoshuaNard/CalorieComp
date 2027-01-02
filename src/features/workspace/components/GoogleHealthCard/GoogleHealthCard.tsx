import { Button, Card, Tag } from 'antd'
import '@/features/workspace/workspace-card.css'
import '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard.css'

type Props = { connected: boolean; busy?: boolean; onConnect: () => void; onSync: () => void; syncLabel?: string }

function GoogleHealthCard({ connected, busy = false, onConnect, onSync, syncLabel = 'Sync last 7 days' }: Props) {
  return (
    <Card
      className="feature-card provider-card"
      aria-labelledby="google-health-title"
      classNames={{ body: 'feature-card-content' }}
    >
      <div className="feature-body">
        <h2 id="google-health-title">Google Health</h2>
        {connected && <Tag color="success">Connected</Tag>}
      </div>

      {connected
        ? <Button disabled={busy} onClick={onSync}>{syncLabel}</Button>
        : (
          <Button
            disabled={busy}
            onClick={onConnect}
            type="primary"
          >
            Connect Google account
          </Button>
        )}
    </Card>
  )
}

export default GoogleHealthCard
