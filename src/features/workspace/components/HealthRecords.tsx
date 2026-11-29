import type { HealthRecord } from '../types'
import { Badge } from '../../../components/ui/badge'
import { Card, CardContent } from '../../../components/ui/card'
import './HealthRecords.css'

type Props = { records: HealthRecord[] }

function HealthRecords({ records }: Props) {
  return <Card className="feature-card data-card" aria-labelledby="health-records-title">
    <CardContent className="data-card-content">
    <div className="data-heading"><span className="card-kicker">YOUR RECENT DATA</span><Badge variant="muted">Last 7 days</Badge></div>
    <div className="feature-body"><h2 id="health-records-title">Health records</h2>
      {records.length ? <div className="record-list">{records.map((record, index) => <div className="record-row" key={`${record.date}-${record.type}-${index}`}>
        <span>{record.date}</span><strong>{record.type.replaceAll('-', ' ')}</strong><code>{JSON.stringify(record.value)}</code>
      </div>)}</div> : <p>Sync to load your recent daily steps, distance, active energy, and sleep data.</p>}
    </div>
    </CardContent>
  </Card>
}

export default HealthRecords
