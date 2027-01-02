import { Modal, Segmented, Select } from 'antd'
import { useState } from 'react'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { knownSections, metrics, viewSections } from '../competitionGoals'
import type { CompetitionView, SectionKey } from '../competitionGoals'
import { CustomizeRow } from './CustomizeRow'

type Row = { key: SectionKey; visible: boolean }

function rowsOf(view: CompetitionView): Row[] {
  return [
    ...knownSections(view.sections).map(key => ({ key, visible: true })),
    ...viewSections.filter(section => !view.sections.includes(section.key)).map(section => ({ key: section.key, visible: false })),
  ]
}

type Props = {
  open: boolean
  view: CompetitionView
  saving: boolean
  error: string
  onCancel: () => void
  onSave: (view: CompetitionView) => void
}

export function CompetitionCustomize({ open, view, saving, error, onCancel, onSave }: Props) {
  const [rows, setRows] = useState<Row[]>(() => rowsOf(view))
  const [feedScope, setFeedScope] = useState(view.feed_scope)
  const [metric, setMetric] = useState(view.metric)

  const [wasOpen, setWasOpen] = useState(open)

  // Start from the saved layout only on opening, so a sync or a failed save doesn't undo unsaved changes.
  if (open !== wasOpen) {
    setWasOpen(open)

    if (open) {
      setRows(rowsOf(view))
      setFeedScope(view.feed_scope)
      setMetric(view.metric)
    }
  }

  function move(index: number, offset: number) {
    setRows(current => {
      const next = [...current]
      const [row] = next.splice(index, 1)
      next.splice(index + offset, 0, row)
      return next
    })
  }

  function toggle(key: SectionKey, visible: boolean) {
    setRows(current => current.map(row => row.key === key ? { ...row, visible } : row))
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
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <div className="competition-settings">
        <h3>Sections</h3>
        <p className="competition-customize-hint">Turn sections on or off and arrange them in the order you want.</p>

        <div className="competition-customize-list">
          {rows.map((row, index) => (
            <CustomizeRow
              key={row.key}
              sectionKey={row.key}
              visible={row.visible}
              first={index === 0}
              last={index === rows.length - 1}
              onToggle={visible => toggle(row.key, visible)}
              onMove={offset => move(index, offset)}/>
          ))}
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
