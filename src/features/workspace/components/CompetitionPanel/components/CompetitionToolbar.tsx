import { Button } from 'antd'
import { RefreshCw, Settings2, SlidersHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'
import { dateLabel } from '../competitionGoals'

type Props = {
  start: string
  end: string
  mockData?: boolean
  disabled?: boolean
  syncing?: boolean
  /** Whether refreshing syncs health data first. */
  canSync: boolean
  onRefresh: () => void
  onOpenSettings: () => void
  onCustomize: () => void
  /** Shown before the buttons. */
  children?: ReactNode
}

export function CompetitionToolbar(props: Props) {
  const { start, end, mockData, disabled, syncing, canSync, onRefresh, onOpenSettings, onCustomize, children } = props

  return (
    <div className="competition-toolbar">
      <div className="competition-period">
        <span className="competition-live-dot"/>
        {' Last 7 days '}
        {mockData && <span>· Sample data</span>}
        {' '}
        <span>·</span>
        {` ${dateLabel(start)} – ${dateLabel(end)}`}
      </div>

      <div className="competition-actions">
        {children}

        <Button
          className="competition-refresh"
          icon={<RefreshCw size={16}/>}
          aria-label={canSync ? 'Sync your data' : 'Refresh competition'}
          disabled={disabled}
          loading={syncing}
          onClick={onRefresh}
        >
          <span className="competition-action-label">{canSync ? 'Sync' : 'Refresh'}</span>
        </Button>

        <Button
          aria-label="Goals & friends"
          icon={<Settings2 size={16}/>}
          disabled={disabled}
          onClick={onOpenSettings}
        >
          <span className="competition-action-label">Goals & friends</span>
          <span className="competition-action-short">Goals</span>
        </Button>

        <Button
          aria-label="Customize competition"
          icon={<SlidersHorizontal size={16}/>}
          disabled={disabled}
          onClick={onCustomize}
        >
          <span className="competition-action-label">Customize</span>
        </Button>
      </div>
    </div>
  )
}
