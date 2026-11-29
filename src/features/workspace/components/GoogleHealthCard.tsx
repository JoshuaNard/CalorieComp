import { ArrowRight, RefreshCw, Watch } from 'lucide-react'
import './GoogleHealthCard.css'

type Props = { connected: boolean; busy?: boolean; onConnect: () => void; onSync: () => void }

function GoogleHealthCard({ connected, busy = false, onConnect, onSync }: Props) {
  return <section className="feature-card provider-card" aria-labelledby="google-health-title">
    <div className="feature-icon"><Watch size={21}/></div>
    <div className="feature-body"><span className="card-kicker">DEVICE DATA</span><h2 id="google-health-title">Google Health</h2><p>Connect Fitbit and Pixel device data with your permission.</p></div>
    {connected
      ? <button className="secondary-button" disabled={busy} onClick={onSync}><RefreshCw size={15}/> Sync last 7 days</button>
      : <button className="primary-button" disabled={busy} onClick={onConnect}>Connect Google account <ArrowRight size={15}/></button>}
  </section>
}

export default GoogleHealthCard
