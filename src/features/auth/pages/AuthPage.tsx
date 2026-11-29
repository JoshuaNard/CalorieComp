import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Activity, ShieldCheck, UsersRound } from 'lucide-react'
import { apiRequest } from '../../../shared/api/client'
import Brand from '../../../shared/components/Brand'
import StatusMessage from '../../../shared/components/StatusMessage'
import { Button } from '../../../components/ui/button'
import { Card, CardContent } from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
import ThemeToggle from '../../../shared/theme/ThemeToggle'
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
    <div className="auth-topbar"><Brand/><ThemeToggle/></div>
    <div className="auth-layout">
      <section className="auth-story">
        <div className="story-eyebrow"><span/> SMALL STEPS, STRONGER TOGETHER</div>
        <h1>Make feeling good<br/><em>a team sport.</em></h1>
        <p>Build healthier routines with the people who make showing up easier.</p>
        <div className="story-points">
          <div><span className="story-icon"><Activity size={17}/></span><span><strong>Your progress, in view</strong><small>Bring your daily health data together.</small></span></div>
          <div><span className="story-icon"><UsersRound size={17}/></span><span><strong>Motivation that feels human</strong><small>Invite friends and keep each other moving.</small></span></div>
          <div><span className="story-icon"><ShieldCheck size={17}/></span><span><strong>Private by default</strong><small>You decide what to share, and with whom.</small></span></div>
        </div>
        <div className="story-orbit orbit-one"/><div className="story-orbit orbit-two"/>
      </section>
      <Card className="auth-card">
      <CardContent className="auth-card-content">
      <div className="auth-kicker">YOUR WELLBEING, TOGETHER</div>
      <h2>{mode === 'register' ? 'Start with a small step.' : 'Welcome back.'}</h2>
      <p className="auth-intro">{mode === 'register' ? 'Create an account to get your circle moving.' : 'Sign in to pick up where you left off.'}</p>
      <div className="auth-tabs" aria-label="Account access"><button type="button" aria-pressed={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Create account</button><button type="button" aria-pressed={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Sign in</button></div>
      <form className="auth-form" onSubmit={submit}>
        <label>Username<Input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></label>
        {mode === 'register' && <label>Email <span className="optional">OPTIONAL</span><Input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        <label>Password<Input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 10 : undefined} value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {mode === 'register' && <span className="field-hint">Use at least 10 characters.</span>}
        {error && <StatusMessage kind="error">{error}</StatusMessage>}
        <Button className="full-width" size="lg" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create your account' : 'Sign in to your account'}<ArrowRight size={16}/></Button>
      </form>
      <p className="auth-footnote"><ShieldCheck size={14}/> Your health information belongs to you. Sharing is always your choice.</p>
      </CardContent>
      </Card>
    </div>
    <footer className="auth-footer">A healthier rhythm, made together <span>·</span> CalorieComp</footer>
  </main>
}

export default AuthPage
