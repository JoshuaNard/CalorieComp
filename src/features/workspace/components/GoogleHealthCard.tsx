import { ArrowRight, RefreshCw, Watch } from 'lucide-react'
import { Badge } from '../../../components/ui/badge'
import { Button } from '../../../components/ui/button'
import { Card, CardContent } from '../../../components/ui/card'
import './GoogleHealthCard.css'

type Props = { connected: boolean; busy?: boolean; onConnect: () => void; onSync: () => void }

function GoogleHealthCard({ connected, busy = false, onConnect, onSync }: Props) {
  return <Card className="feature-card provider-card" aria-labelledby="google-health-title">
    <CardContent className="feature-card-content">
    <div className="feature-icon"><Watch size={21}/></div>
    <div className="feature-body"><span className="card-kicker">DEVICE DATA</span><h2 id="google-health-title">Google Health</h2><p>Connect Fitbit and Pixel device data with your permission.</p></div>
    {connected && <Badge className="connection-badge" variant="success">Connected</Badge>}
    {connected
      ? <Button variant="secondary" disabled={busy} onClick={onSync}><RefreshCw size={15}/> Sync last 7 days</Button>
      : <Button disabled={busy} onClick={onConnect}>Connect Google account <ArrowRight size={15}/></Button>}
    </CardContent>
  </Card>
}

export default GoogleHealthCard
