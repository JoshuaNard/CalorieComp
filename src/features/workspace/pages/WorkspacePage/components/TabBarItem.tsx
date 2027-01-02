import type { ReactNode } from 'react'

type Props = {
  label: string
  icon: ReactNode
  current: boolean
  /** Replaces the label for screen readers when it says more. */
  description?: string
  onClick: () => void
}

export function TabBarItem({ label, icon, current, description, onClick }: Props) {
  return (
    <button
      type="button"
      className="tab-bar-item"
      aria-label={description}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}
