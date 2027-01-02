import { Alert, Button, Card, Input } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest } from '@/shared/api/client'
import Brand from '@/shared/components/Brand/Brand'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import '@/features/auth/pages/AuthPage/AuthPage.css'

type Props = { onAuthenticated: (token: string) => void }
const GOOGLE_HEALTH_PROFILE_REQUIRED = Symbol('Google Health profile required')
const GOOGLE_VERIFIER_KEY = 'caloriecomp-google-verifier'

const googleSignInErrors: Record<string, string> = {
  expired: 'The Google sign-in session expired. Start again from this page.',
  denied: 'Google did not complete authorization. Try signing in again.',
  scope_denied: 'Google did not grant every permission CalorieComp needs. Sign in again and allow the requested access.',
  oauth_unreachable: 'CalorieComp could not reach the Google OAuth token service. Try again shortly.',
  oauth_exchange: 'The Google OAuth token exchange failed. Ask the site owner to check the OAuth client, callback URL, and requested scopes.',
  google_identity: 'CalorieComp could not verify your Google account identity. Try signing in again.',
  health_api_disabled: 'Google Health API is disabled for this app. Ask the site owner to enable it in the Google Cloud project used for sign-in.',
  health_access: 'The Google Health API refused access. Check that the API is enabled in the OAuth project and the requested Health permissions are granted.',
  health_unavailable: 'CalorieComp could not read your profile from the Google Health API. Try again shortly.',
  account_disabled: 'Your CalorieComp account is disabled.',
  account_conflict: 'This Google Health account is connected to more than one account or a different Google identity. Sign in using your existing CalorieComp account.',
  account_save: 'Google authorized access, but CalorieComp could not save your account connection. Please contact the site owner.',
}

type AuthResponse = { token: string; username: string }

function AuthPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | typeof GOOGLE_HEALTH_PROFILE_REQUIRED>('')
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

    if (result === 'health_profile') {
      setError(GOOGLE_HEALTH_PROFILE_REQUIRED)
      return
    }

    if (result !== 'complete') {
      setError(Object.hasOwn(googleSignInErrors, result) ? googleSignInErrors[result] : 'Google sign-in could not be completed. Try again.')
      return
    }

    if (!verifier) {
      setError('The original sign-in tab could not be verified. Start again and finish in the same tab.')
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
        body: JSON.stringify({ username, password, ...(mode === 'register' ? { email, invite_code: inviteCode.trim() } : {}) }),
      })

      setPassword('')
      onAuthenticated(result.token)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <Brand/>

      <Card className="auth-card">
        <h1>{mode === 'register' ? 'Create your account' : 'Sign in'}</h1>

        {error === GOOGLE_HEALTH_PROFILE_REQUIRED ? (
          <Alert
            className="status-message"
            type="info"
            title="Set up Google Health to import your data"
            description={
              <>
                <p>Open the Google Health app with the same Google account you just used. Create a Health profile or move your existing Fitbit account to Google, then return here and try again.</p>
                <p>Wear an Oura Ring instead? Create an account with a username and password, then connect Oura.</p>

                <a
                  href="https://fitbit.google.com/auth/signup"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Set up Google Health
                </a>
              </>
            }/>
        ) : error && <StatusMessage kind="error">{error}</StatusMessage>}

        <form className="auth-form" onSubmit={submit}>
          <label>
            Username
            <Input
              autoComplete="username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              required />
          </label>

          {mode === 'register' && (
            <label>
              Email
              {' '}
              <span className="optional">(optional)</span>

              <Input
                type="email"
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)} />
            </label>
          )}

          <label>
            Password
            <Input
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 10 : undefined}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required />
          </label>

          {mode === 'register' && (
            <label>
              Invite code
              {' '}
              <span className="optional">(if you were given one)</span>

              <Input
                autoComplete="off"
                value={inviteCode}
                onChange={e => setInviteCode(e.target.value)} />
            </label>
          )}

          {mode === 'register' && <><span className="field-hint">Use at least 10 characters.</span><p className="auth-link-notice">After creating your account, you’ll connect the Google Health or Oura account with your health data.</p></>}

          <Button
            className="full-width"
            type="primary"
            size="large"
            htmlType="submit"
            disabled={busy || googleBusy}
          >
            {busy ? 'Please wait…' : mode === 'register' ? 'Create your account' : 'Sign in to your account'}
          </Button>
        </form>

        <div className="google-sign-in">
          <Button
            block
            disabled={busy}
            loading={googleBusy}
            onClick={signInWithGoogle}
          >
            Sign in with Google
          </Button>

          <p>You can also sign in with your Google account and complete your CalorieComp profile.</p>
        </div>

        <div className="auth-switch">
          <span>{mode === 'register' ? 'Already have an account?' : 'New to CalorieComp?'}</span>

          <Button
            type="link"
            onClick={() => {
              setMode(mode === 'register' ? 'login' : 'register')
              setError('')
            }}
          >
            {mode === 'register' ? 'Sign in' : 'Create account'}
          </Button>
        </div>
      </Card>

      <nav className="auth-legal" aria-label="Legal">
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/terms.html">Terms of Service</a>
      </nav>
    </main>
  )
}

export default AuthPage
