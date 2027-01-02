import { Button, Card } from 'antd'
import { Brand } from '@/shared/components/Brand/Brand'
import { StatusMessages } from './StatusMessages'
import '@/features/auth/pages/AuthPage/AuthPage.css'

type Props = {
  name: string
  ouraAvailable: boolean
  busy: boolean
  error: string
  onConnectGoogle: () => void
  onConnectOura: () => void
  onSignOut: () => void
}

/** Shown until someone links a source of health data. */
export function ConnectHealth({ name, ouraAvailable, busy, error, onConnectGoogle, onConnectOura, onSignOut }: Props) {
  const instructions = ouraAvailable
    ? 'Link Google Health if you wear a Fitbit, or Oura if you wear a ring,'
    : 'Link the Google account you use for your health data'

  return (
    <main className="auth-page">
      <Brand/>

      <Card className="auth-card">
        <h1>{ouraAvailable ? 'Connect your health data' : 'Connect Google Health'}</h1>
        <p>Welcome, {name}. {instructions} to access competitions and track your goals.</p>
        <StatusMessages error={error}/>

        <div className="account-setup-actions">
          <Button
            block
            type="primary"
            size="large"
            loading={busy}
            onClick={onConnectGoogle}
          >
            Link Google Health
          </Button>

          {ouraAvailable && (
            <Button
              block
              size="large"
              disabled={busy}
              onClick={onConnectOura}
            >
              Connect Oura
            </Button>
          )}

          <Button type="text" onClick={onSignOut}>Sign out</Button>
        </div>
      </Card>
    </main>
  )
}
