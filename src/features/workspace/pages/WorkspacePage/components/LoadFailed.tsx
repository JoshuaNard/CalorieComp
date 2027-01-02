import { Button } from 'antd'

type Props = {
  onRetry: () => void
  onSignOut: () => void
}

export function LoadFailed({ onRetry, onSignOut }: Props) {
  return (
    <main className="workspace-loading" aria-label="Could not load your account">
      <p>Couldn't reach CalorieComp. Check your connection and try again.</p>

      <div className="workspace-loading-actions">
        <Button type="primary" onClick={onRetry}>Try again</Button>
        <Button type="text" onClick={onSignOut}>Sign out</Button>
      </div>
    </main>
  )
}
