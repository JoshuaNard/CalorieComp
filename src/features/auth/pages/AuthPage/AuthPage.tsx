import { Button, Card, Input } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest } from '@/shared/api/client'
import Brand from '@/shared/components/Brand/Brand'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import '@/features/auth/pages/AuthPage/AuthPage.css'

type Props = { onAuthenticated: (token: string) => void }
const GOOGLE_VERIFIER_KEY = 'caloriecomp-google-verifier'

type AuthResponse = { token: string; username: string }

function AuthPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [googleBusy, setGoogleBusy] = useState(false)
  const completingGoogle = useRef(false)

  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get('google_sign_in')
    if (!result || completingGoogle.current) return
    completingGoogle.current = true
    url.searchParams.delete('google_sign_in')
    window.history.replaceState({}, '', url)

    const verifier = sessionStorage.getItem(GOOGLE_VERIFIER_KEY)
    sessionStorage.removeItem(GOOGLE_VERIFIER_KEY)
    if (result !== 'complete' || !verifier) {
      setError('Google sign-in could not be completed. Try again and allow the requested Google Health permissions.')
      return
    }

    setGoogleBusy(true)
    apiRequest<{ token: string }>('/auth/google/finish/', undefined, {
      method: 'POST',
      body: JSON.stringify({ verifier }),
    }).then(({ token }) => {
      url.searchParams.set('google_health', 'connected')
      window.history.replaceState({}, '', url)
      onAuthenticated(token)
    }).catch(caught => {
      setError(caught instanceof Error ? caught.message : 'Google sign-in failed.')
      setGoogleBusy(false)
    })
  }, [onAuthenticated])

  async function signInWithGoogle() {
    setGoogleBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ authorization_url: string; verifier: string }>(
        '/auth/google/start/', undefined, { method: 'POST' },
      )
      sessionStorage.setItem(GOOGLE_VERIFIER_KEY, result.verifier)
      window.location.assign(result.authorization_url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start Google sign-in.')
      setGoogleBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const route = mode === 'register' ? '/auth/register/' : '/auth/login/'
      const result = await apiRequest<AuthResponse>(route, undefined, {
        method: 'POST',
        body: JSON.stringify({ username, password, ...(mode === 'register' ? { email } : {}) }),
      })
      setPassword('')
      onAuthenticated(result.token)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-page">
    <Brand/>
    <Card className="auth-card">
      <h1>{mode === 'register' ? 'Create your account' : 'Sign in'}</h1>
      <div className="google-sign-in">
        <Button block type="primary" disabled={busy} loading={googleBusy} onClick={signInWithGoogle}>Sign in with Google</Button>
        <p>Use the same account as in the Google Health app to import steps, distance, active energy, and sleep.</p>
      </div>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      <form className="auth-form" onSubmit={submit}>
        <label>Username<Input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></label>
        {mode === 'register' && <label>Email <span className="optional">(optional)</span><Input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        <label>Password<Input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 10 : undefined} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {mode === 'register' && <span className="field-hint">Use at least 10 characters.</span>}
        <Button className="full-width" size="large" htmlType="submit" disabled={busy || googleBusy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create your account' : 'Sign in to your account'}</Button>
      </form>
      <div className="auth-switch">
        <span>{mode === 'register' ? 'Already have an account?' : 'New to CalorieComp?'}</span>
        <Button type="link" onClick={() => {
          setMode(mode === 'register' ? 'login' : 'register')
          setError('')
        }}>
          {mode === 'register' ? 'Sign in' : 'Create account'}
        </Button>
      </div>
    </Card>
  </main>
}

export default AuthPage
