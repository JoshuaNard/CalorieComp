import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { apiRequest } from '../../../shared/api/client'
import Brand from '../../../shared/components/Brand'
import StatusMessage from '../../../shared/components/StatusMessage'
import './AuthPage.css'

type Props = { onAuthenticated: (token: string) => void }
type AuthResponse = { token: string; username: string }

function AuthPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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
    <section className="auth-card">
      <Brand />
      <div className="auth-kicker">YOUR WELLBEING, TOGETHER</div>
      <h1>{mode === 'register' ? 'Start with a small step.' : 'Welcome back.'}</h1>
      <p className="auth-intro">Sign in to connect Google Health, keep your data private, and find your people.</p>
      <div className="auth-tabs"><button className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Create account</button><button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Sign in</button></div>
      <form className="auth-form" onSubmit={submit}>
        <label>Username<input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></label>
        {mode === 'register' && <label>Email <span className="optional">OPTIONAL</span><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        <label>Password<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 10 : undefined} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {mode === 'register' && <span className="field-hint">Use at least 10 characters.</span>}
        {error && <StatusMessage kind="error">{error}</StatusMessage>}
        <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create your account' : 'Sign in to your account'}<ArrowRight size={16}/></button>
      </form>
      <p className="auth-footnote">Your health information belongs to you. Sharing with friends will always be your choice.</p>
    </section>
  </main>
}

export default AuthPage
