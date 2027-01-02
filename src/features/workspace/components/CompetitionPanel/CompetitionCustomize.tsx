import { Button, Modal, Segmented, Select, Switch } from 'antd'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { knownSections, metrics, viewSections } from './competitionGoals'
import type { CompetitionView, SectionKey } from './competitionGoals'

type Row = { key: SectionKey; visible: boolean }

function rowsOf(view: CompetitionView): Row[] {
  return [
    ...knownSections(view.sections).map(key => ({ key, visible: true })),
    ...viewSections.filter(section => !view.sections.includes(section.key)).map(section => ({ key: section.key, visible: false })),
  ]
}

export default function CompetitionCustomize({ open, view, saving, onCancel, onSave }: {
  open: boolean; view: CompetitionView; saving: boolean; onCancel: () => void; onSave: (view: CompetitionView) => void
}) {
  const [rows, setRows] = useState<Row[]>(() => rowsOf(view))
  const [feedScope, setFeedScope] = useState(view.feed_scope)
  const [metric, setMetric] = useState(view.metric)
  useEffect(() => {
    if (!open) return
    setRows(rowsOf(view))
    setFeedScope(view.feed_scope)
    setMetric(view.metric)
  }, [open, view])

  function move(index: number, offset: number) {
    setRows(current => {
      const next = [...current]
      const [row] = next.splice(index, 1)
      next.splice(index + offset, 0, row)
      return next
    })
  }

  return (
    <Modal
      className="workspace-modal"
      title="Customize competition"
      open={open}
      onCancel={onCancel}
      okText="Save layout"
      confirmLoading={saving}
      onOk={() => onSave({ sections: rows.filter(row => row.visible).map(row => row.key), feed_scope: feedScope, metric })}
      destroyOnHidden
    >
      <div className="competition-settings">
        <h3>Sections</h3>
        <p className="competition-customize-hint">Turn sections on or off and arrange them in the order you want.</p>

        <div className="competition-customize-list">
          {rows.map((row, index) => {
            const section = viewSections.find(item => item.key === row.key)!
            return (
              <div className={`competition-customize-row ${row.visible ? '' : 'competition-customize-hidden'}`} key={row.key}>
                <Switch
                  size="small"
                  aria-label={`Show ${section.label}`}
                  checked={row.visible}
                  onChange={visible => setRows(current => current.map(item => item.key === row.key ? { ...item, visible } : item))}/>

                <div><strong>{section.label}</strong><small>{section.description}</small></div>

                <Button
                  type="text"
                  size="small"
                  aria-label={`Move ${section.label} up`}
                  disabled={index === 0}
                  icon={<ChevronUp size={16}/>}
                  onClick={() => move(index, -1)}/>

                <Button
                  type="text"
                  size="small"
                  aria-label={`Move ${section.label} down`}
                  disabled={index === rows.length - 1}
                  icon={<ChevronDown size={16}/>}
                  onClick={() => move(index, 1)}/>
              </div>
            )
          })}
        </div>

        <h3>Workout feed shows</h3>

        <Segmented<CompetitionView['feed_scope']>
          aria-label="Workout feed shows"
          value={feedScope}
          onChange={setFeedScope}
          options={[{ label: 'All friends', value: 'friends' }, { label: 'Competitors only', value: 'competitors' }]}/>

        <h3>Default leaderboard</h3>

        <Select
          aria-label="Default leaderboard"
          value={metric}
          onChange={setMetric}
          options={[{ value: 'overall', label: 'Overall score' }, ...metrics.map(item => ({ value: item.key, label: item.label }))]}/>
      </div>
    </Modal>
  )
}
