import type { HealthRecord } from '../types'
import './HealthRecords.css'

type Props = { records: HealthRecord[] }

function HealthRecords({ records }: Props) {
  return <section className="feature-card data-card" aria-labelledby="health-records-title">
    <div className="feature-body"><span className="card-kicker">YOUR RECENT DATA</span><h2 id="health-records-title">Health records</h2>
      {records.length ? <div className="record-list">{records.map((record, index) => <div className="record-row" key={`${record.date}-${record.type}-${index}`}>
        <span>{record.date}</span><strong>{record.type.replaceAll('-', ' ')}</strong><code>{JSON.stringify(record.value)}</code>
      </div>)}</div> : <p>Sync to load your recent daily steps, distance, active energy, and sleep data.</p>}
    </div>
  </section>
}

export default HealthRecords
