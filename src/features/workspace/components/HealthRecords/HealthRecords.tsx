import { Card } from 'antd'
import type { HealthRecord } from '@/features/workspace/types'
import '@/features/workspace/workspace-card.css'
import '@/features/workspace/components/HealthRecords/HealthRecords.css'

type Props = { records: HealthRecord[] }

function HealthRecords({ records }: Props) {
  return <Card className="feature-card" aria-labelledby="health-records-title">
    <h2 id="health-records-title">Health records</h2>
    {records.length ? <div className="record-list">{records.map((record, index) => <div className="record-row" key={`${record.date}-${record.type}-${index}`}>
      <span>{record.date}</span><strong>{record.type.replaceAll('-', ' ')}</strong><code>{JSON.stringify(record.value)}</code>
    </div>)}</div> : <p>Sync to load your recent daily steps, distance, active energy, and sleep data.</p>}
  </Card>
}

export default HealthRecords
