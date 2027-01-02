import { Button, Modal, Popconfirm, Select } from 'antd'
import { useState } from 'react'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import { WORKOUT_TYPES } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import { toField } from './workoutTimes'

type Props = {
  workout: Workout
  busy: boolean
  error: string
  onSave: (changes: Record<string, string>) => void
  onDelete: () => void
  onClose: () => void
}

function WorkoutEditor({ workout, busy, error, onSave, onDelete, onClose }: Props) {
  const original = { type: workout.type, start: toField(workout.started_at), end: workout.ended_at ? toField(workout.ended_at) : '' }
  const [type, setType] = useState(original.type)
  const [start, setStart] = useState(original.start)
  const [end, setEnd] = useState(original.end)

  function save() {
    // Send only what changed: the fields drop seconds, so an untouched time would shift slightly.
    const changes: Record<string, string> = {}
    if (type !== original.type) changes.type = type
    if (start !== original.start) changes.started_at = new Date(start).toISOString()
    if (end !== original.end) changes.ended_at = new Date(end).toISOString()
    if (Object.keys(changes).length) onSave(changes)
    else onClose()
  }

  return (
    <Modal
      title="Edit workout"
      className="workspace-modal"
      open
      onCancel={onClose}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      footer={[
        <Popconfirm
          key="delete"
          title="Delete this workout?"
          okText="Delete"
          okButtonProps={{ danger: true }}
          onConfirm={onDelete}
        >
          <Button
            danger
            type="text"
            disabled={busy}
          >
            Delete workout
          </Button>
        </Popconfirm>,
        <Button
          key="save"
          type="primary"
          loading={busy}
          disabled={!start || (workout.ended_at !== null && !end)}
          onClick={save}
        >
          Save
        </Button>,
      ]}
    >
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <div className="workout-editor">
        <label>
          Workout type
          <Select
            aria-label="Workout type"
            value={type}
            onChange={setType}
            options={WORKOUT_TYPES}/>
        </label>

        <label>
          Started
          <input
            type="datetime-local"
            value={start}
            onChange={event => setStart(event.target.value)}/>
        </label>

        {workout.ended_at && (
          <label>
            Ended
            <input
              type="datetime-local"
              value={end}
              onChange={event => setEnd(event.target.value)}/>
          </label>
        )}
      </div>
    </Modal>
  )
}

export default WorkoutEditor
