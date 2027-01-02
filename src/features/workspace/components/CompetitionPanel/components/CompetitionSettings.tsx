import { Checkbox, InputNumber, Modal, Select } from 'antd'
import type { FriendSummary } from '@/features/workspace/types'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { metrics } from '../competitionGoals'
import type { Preferences } from '../preferences'

type Props = {
  open: boolean
  friends: FriendSummary[]
  /** The unsaved choices. */
  draft: Preferences | null
  saving: boolean
  error: string
  onChange: (draft: Preferences) => void
  onCancel: () => void
  onSave: () => void
}

export function CompetitionSettings({ open, friends, draft, saving, error, onChange, onCancel, onSave }: Props) {
  return (
    <Modal
      className="workspace-modal"
      title="Goals & friends"
      open={open}
      onCancel={onCancel}
      onOk={onSave}
      okText="Save competition"
      confirmLoading={saving}
      destroyOnHidden
    >
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      {draft && (
        <div className="competition-settings">
          <label htmlFor="competition-friends">Friends in your competition</label>

          <Select
            id="competition-friends"
            mode="multiple"
            placeholder="Select accepted friends"
            options={friends.map(friend => ({ value: friend.username, label: friend.username }))}
            value={draft.friends}
            onChange={value => onChange({ ...draft, friends: value })}/>

          {!friends.length && <p>Add friends using the Friends icon in the navbar.</p>}
          <h3>Weekly targets</h3>

          <div className="competition-goal-inputs">
            {metrics.map(metric => (
              <label key={metric.key}>
                <span>{`${metric.label} (${metric.unit})`}</span>

                <InputNumber
                  min={1}
                  max={metric.max}
                  precision={0}
                  value={draft[metric.goal]}
                  onChange={value => value !== null && onChange({ ...draft, [metric.goal]: value })}/>
              </label>
            ))}
          </div>

          <h3>Progress sharing</h3>

          <Checkbox
            checked={draft.share_progress}
            onChange={event => onChange({ ...draft, share_progress: event.target.checked })}
          >
            Share my seven-day step total with accepted friends
          </Checkbox>

          <Checkbox
            checked={draft.share_extended_progress}
            onChange={event => onChange({ ...draft, share_extended_progress: event.target.checked })}
          >
            Share my calorie, workout, sleep and distance totals with accepted friends
          </Checkbox>
        </div>
      )}
    </Modal>
  )
}
