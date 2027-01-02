import { Button, Card, Popconfirm, Tag } from 'antd'
import '@/features/workspace/workspace-card.css'
import '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard.css'
import '@/features/workspace/components/OuraCard/OuraCard.css'

/** `available` is whether this server is set up for Oura. */
export type OuraStatus = { available: boolean; connected: boolean; needs_reconnect?: boolean }
type Props = {
  status: OuraStatus; busy?: boolean; googleLinked: boolean; syncLabel: string
  onConnect: () => void; onDisconnect: () => void; onSync: () => void
}

function OuraCard({ status, busy = false, googleLinked, syncLabel, onConnect, onDisconnect, onSync }: Props) {
  if (!status.connected && !status.available) return null
  return (
    <Card
      className="feature-card provider-card"
      aria-labelledby="oura-title"
      classNames={{ body: 'feature-card-content' }}
    >
      <div className="feature-body">
        <h2 id="oura-title">Oura</h2>
        {status.connected && (status.needs_reconnect ? <Tag color="warning">Reconnect needed</Tag> : <Tag color="success">Connected</Tag>)}
      </div>

      <div className="oura-actions">
        {status.connected && (status.needs_reconnect
          ? (
            <Button
              disabled={busy}
              onClick={onConnect}
              type="primary"
            >
              Reconnect
            </Button>
          )
          : <Button disabled={busy} onClick={onSync}>{syncLabel}</Button>)}

        {status.connected
          ? (
            <Popconfirm
              title="Disconnect Oura?"
              okText="Disconnect"
              onConfirm={onDisconnect}
              description={googleLinked ? 'CalorieComp will go back to using Google Health.' : 'You’ll need to connect a health account to keep using CalorieComp.'}
            >
              <Button disabled={busy}>Disconnect</Button>
            </Popconfirm>
          )
          : <Button disabled={busy} onClick={onConnect}>Connect Oura</Button>}
      </div>

      {!status.connected && <p className="oura-note">Wear an Oura Ring? Connecting it replaces Google Health as your data source.</p>}
    </Card>
  )
}

export default OuraCard
