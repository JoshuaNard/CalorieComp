import type { CSSProperties, ReactNode } from 'react'
import '@/features/workspace/components/CompetitionPanel/CompetitionPanel.css'

type Props = {
  percent: number
  color: string
  children?: ReactNode
}

export function GoalRing({ percent, color, children }: Props) {
  return (
    <div className="competition-ring" style={{ '--ring-color': color, '--ring-percent': `${percent}%` } as CSSProperties}>
      <div className="competition-ring-center">{children}</div>
    </div>
  )
}
