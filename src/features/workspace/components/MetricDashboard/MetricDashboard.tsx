import { Button, Checkbox, Input, Modal, Select } from 'antd'
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { apiRequest } from '@/shared/api/client'
import type { HealthRecord } from '@/features/workspace/types'
import './MetricDashboard.css'

type Metric = { id: string; category: string; available: boolean }
type ChartType = 'value' | 'line' | 'bar' | 'area'
type Widget = { type: string; field: string; chart: ChartType }
type Preferences = { widgets: Widget[]; sections: string[]; catalog: Metric[] }
type Props = { token: string; records: HealthRecord[]; date: string; today: string; onRecords: (records: HealthRecord[]) => void; onSections: (sections: string[]) => void; onDateChange: (date: string) => void }

const label = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, char => char.toUpperCase())

function fields(value: unknown, path = ''): [string, string | number | boolean][] {
  if (value === null || value === undefined) return []
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => fields(child, path ? path + '.' + key : key))
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? [[path, value]] : []
}

function numeric(value: unknown): value is number | string {
  return (typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value))) && Number.isFinite(Number(value))
}

function numericFields(value: unknown) {
  return fields(value).filter(([key, val]) => numeric(val) && !/(^|\.)(year|month|day|hours|minutes|seconds|nanos)$/.test(key))
}

const fieldLabel = (field: string) => field.split('.').map(label).join(' / ')
const display = (value: unknown) => numeric(value) ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value)

export default function MetricDashboard({ token, records, date, today, onRecords, onSections, onDateChange }: Props) {
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [draft, setDraft] = useState<Widget[] | null>(null)
  const [sections, setSections] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState<Widget | null>(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let active = true
    apiRequest<Preferences>('/health-dashboard/', token).then(data => {
      if (active) { setPreferences(data); onSections(data.sections) }
    }).catch(caught => { if (active) setError(caught.message) })
    return () => { active = false }
  }, [token, onSections])
  const forType = (type: string) => records.filter(record => record.type === type).sort((a, b) => a.date.localeCompare(b.date))
  const forDay = (type: string) => records.find(record => record.type === type && record.date === date)
  const options = (type: string) => Array.from(new Set(forType(type).flatMap(record => numericFields(record.value).map(([key]) => key))))
  const chosenField = (widget: Widget) => widget.field || numericFields(forDay(widget.type)?.value)[0]?.[0] || options(widget.type)[0] || ''
  const valueFor = (widget: Widget, record?: HealthRecord) => fields(record?.value).find(([key]) => key === chosenField(widget))?.[1]

  async function save() {
    if (!draft) return
    setSaving(true);
    setError('')

    try {
      const data = await apiRequest<Preferences>('/health-dashboard/', token, { method: 'PUT', body: JSON.stringify({ widgets: draft, sections }) })
      setPreferences(data);
      onSections(data.sections);
      setDraft(null)
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save dashboard.') }
    finally { setSaving(false) }
  }

  async function sync(types: string[]) {
    setSyncing(true);
    setError('')
    const failures: string[] = []

    for (const [index, type] of types.entries()) {
      setProgress(`Syncing ${label(type)} (${index + 1}/${types.length})`)
      const start = new Date(date + 'T12:00:00Z')
      start.setUTCDate(start.getUTCDate() - 6)

      try {
        const data = await apiRequest<{ results: HealthRecord[] }>('/health-dashboard/sync/', token, {
          method: 'POST', body: JSON.stringify({ type, start: start.toISOString().slice(0, 10), end: date }),
        })

        onRecords(data.results)
      } catch { failures.push(label(type)) }
    }

    setProgress(failures.length ? '' : 'Metrics synced')
    if (failures.length) setError('Could not sync: ' + failures.join(', '))
    setSyncing(false)
  }

  function move(index: number, offset: number) {
    setDraft(current => {
      if (!current || index + offset < 0 || index + offset >= current.length) return current

      const next = [...current]

      ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
      return next
    })
  }

  const available = preferences?.catalog.filter(metric => metric.available) ?? []
  const selectedTypes = [...new Set(preferences?.widgets.map(widget => widget.type))].filter(type => available.some(metric => metric.id === type))
  return (
    <section className="metric-dashboard">
      <header className="metric-heading">
        <div>
          <h2>My metrics</h2>

          <input
            aria-label="Metric date"
            type="date"
            value={date}
            max={today}
            onChange={event => { if (event.target.value) onDateChange(event.target.value) }}/>
        </div>

        <div className="metric-actions">
          {selectedTypes.length > 0 && (
            <Button
              size="small"
              loading={syncing}
              onClick={() => void sync(selectedTypes)}
            >
              Sync metrics
            </Button>
          )}

          <Button
            icon={<SlidersHorizontal size={15}/>}
            size="small"
            disabled={!preferences}
            onClick={() => { setDraft(preferences!.widgets); setSections(preferences!.sections); setSearch('') }}
          >
            Customize
          </Button>
        </div>
      </header>

      {error && <p role="alert" className="metric-error">{error}</p>}
      {progress && <p role="status" className="metric-status">{progress}</p>}

      <div className="metric-grid">
        {preferences?.widgets.map((widget, index) => {
          const record = forDay(widget.type)
          const value = valueFor(widget, record)
          const category = preferences.catalog.find(metric => metric.id === widget.type)?.category
          return (
            <button
              className="metric-tile"
              key={index}
              onClick={() => setDetail(widget)}
            >
              <span className="metric-category" data-category={category}>{category}</span>
              <strong>{label(widget.type)}</strong>

              {widget.chart === 'value' ? <span className="metric-value">{value === undefined ? '—' : display(value)}</span> : (
                <MetricChart
                  records={forType(widget.type)}
                  field={chosenField(widget)}
                  chart={widget.chart} />
              )}

              <small>{value === undefined ? record ? 'View readings' : 'No reading' : fieldLabel(chosenField(widget))}</small>
            </button>
          )
        })}
      </div>

      <Modal
        title="Customize overview"
        open={draft !== null}
        onCancel={() => setDraft(null)}
        onOk={save}
        okText="Save view"
        confirmLoading={saving}
        width={650}
      >
        <div className="metric-customize">
          <h3>Overview sections</h3>

          <Checkbox.Group
            options={[{ label: 'Health overview', value: 'health' }]}
            value={sections}
            onChange={setSections}/>

          <h3>Selected metrics</h3>

          {draft?.map((widget, index) => (
            <div className="metric-config-row" key={index}>
              <div>
                <strong>{label(widget.type)}</strong>

                <Select
                  aria-label={`${label(widget.type)} data field`}
                  size="small"
                  value={widget.field}
                  options={[{ label: 'Automatic field', value: '' }, ...Array.from(new Set([widget.field, ...options(widget.type)])).filter(Boolean).map(field => ({ label: fieldLabel(field), value: field }))]}
                  onChange={field => setDraft(current => current!.map((item, i) => i === index ? { ...item, field } : item))}/>

                <Select
                  aria-label={`${label(widget.type)} visualization`}
                  size="small"
                  value={widget.chart ?? 'value'}
                  options={[{label:'Number',value:'value'},{label:'Line chart',value:'line'},{label:'Bar chart',value:'bar'},{label:'Area chart',value:'area'}]}
                  onChange={chart => setDraft(current => current!.map((item, i) => i === index ? { ...item, chart } : item))}/>
              </div>

              <Button
                type="text"
                aria-label="Move up"
                disabled={index === 0}
                icon={<ChevronUp size={16}/>}
                onClick={() => move(index, -1)}/>

              <Button
                type="text"
                aria-label="Move down"
                disabled={index === draft.length - 1}
                icon={<ChevronDown size={16}/>}
                onClick={() => move(index, 1)}/>

              <Button
                type="text"
                aria-label="Remove metric"
                icon={<X size={16}/>}
                onClick={() => setDraft(current => current!.filter((_, i) => i !== index))}/>
            </div>
          ))}

          <h3>Metric library</h3>

          <Input
            placeholder="Search health metrics"
            value={search}
            onChange={event => setSearch(event.target.value)}/>

          {Array.from(new Set(preferences?.catalog.map(metric => metric.category))).map(category => {
            const matching = preferences?.catalog.filter(metric => metric.category === category && label(metric.id).toLowerCase().includes(search.toLowerCase())) ?? []
            return matching.length > 0 && <div key={category}><h4>{category}</h4><div className="metric-library">{matching.map(metric => <button key={metric.id} onClick={() => setDraft(current => [...current!, { type: metric.id, field: '', chart: 'value' }])}><span>{label(metric.id)}{!metric.available && !forType(metric.id).length && <small className="metric-permission">No connected source</small>}</span><span>+</span></button>)}</div></div>
          })}
        </div>
      </Modal>

      <Modal
        title={detail ? label(detail.type) : ''}
        open={detail !== null}
        footer={null}
        onCancel={() => setDetail(null)}
        width={600}
      >
        {detail && (
          <div className="metric-detail">
            <div className="metric-actions">
              <strong>{date}</strong>

              {available.some(metric => metric.id === detail.type) && (
                <Button
                  size="small"
                  loading={syncing}
                  onClick={() => void sync([detail.type])}
                >
                  Sync last 7 days
                </Button>
              )}
            </div>

            <h3>Daily readings</h3>
            {forDay(detail.type) ? <dl>{fields(forDay(detail.type)?.value).map(([key, value]) => <div key={key}><dt>{fieldLabel(key)}</dt><dd>{display(value)}</dd></div>)}</dl> : <p>No reading for this day.</p>}
            <h3>Recent readings</h3>

            <Select
              value={chosenField(detail) || undefined}
              placeholder="Choose a field"
              options={options(detail.type).map(field => ({ label: fieldLabel(field), value: field }))}
              onChange={field => setDetail({ ...detail, field })}/>

            <dl>{forType(detail.type).slice(-14).reverse().map(record => <div key={record.date}><dt>{record.date}</dt><dd>{valueFor(detail, record) === undefined ? '—' : display(valueFor(detail, record))}</dd></div>)}</dl>
          </div>
        )}
      </Modal>
    </section>
  )
}

function MetricChart({ records, field, chart }: { records: HealthRecord[]; field: string; chart: ChartType }) {
  const points = records.slice(-7).map(record => {
    const value = fields(record.value).find(([key]) => key === field)?.[1]
    return { date: record.date, value: numeric(value) ? Number(value) : null }
  }).filter((point): point is { date: string; value: number } => point.value !== null)

  if (!points.length) return <span className="metric-chart-empty">No readings</span>
  const width = 180, height = 52, pad = 5
  const min = Math.min(...points.map(point => point.value)), max = Math.max(...points.map(point => point.value))
  const x = (index: number) => points.length === 1 ? width / 2 : pad + index * (width - pad * 2) / (points.length - 1)
  const y = (value: number) => max === min ? height / 2 : height - pad - (value - min) * (height - pad * 2) / (max - min)
  const coords = points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')
  return (
    <span className="metric-chart-wrap" aria-label={`${chart} chart with ${points.length} readings`}>
      <strong className="metric-chart-current">{display(points.at(-1)!.value)}</strong>

      <svg
        className={`metric-chart metric-chart-${chart}`}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${fieldLabel(field)} over recent days`}
      >
        {chart === 'bar' && points.map((point, index) => (
          <rect
            key={point.date}
            x={x(index) - 5}
            y={y(point.value)}
            width="10"
            height={Math.max(2, height - pad - y(point.value))}
            rx="3"/>
        ))}

        {chart !== 'bar' && (
          <>
            {chart === 'area' && <polygon points={`${x(0)},${height - pad} ${coords} ${x(points.length - 1)},${height - pad}`}/>}
            <polyline points={coords}/>

            {points.map((point, index) => (
              <circle
                key={point.date}
                cx={x(index)}
                cy={y(point.value)}
                r="2.5"/>
            ))}
          </>
        )}
      </svg>

      <small>{points[0].date.slice(5)} – {points.at(-1)!.date.slice(5)}</small>
    </span>
  )
}
