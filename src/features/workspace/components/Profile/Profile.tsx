import { Avatar, Button, Card, Input, InputNumber, Segmented } from 'antd'
import { KeyRound, LogOut, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { apiRequest } from '@/shared/api/client'
import { Brand } from '@/shared/components/Brand/Brand'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'
import { useTheme } from '@/shared/theme/ThemeProvider/useTheme'
import type { ThemePreference } from '@/shared/theme/ThemeProvider/themePreference'
import type { Account, ProfileDetails } from '@/features/workspace/types'
import './Profile.css'

type Props = {
  account: Account
  /** Called when the theme is saved. */
  onThemeSaved?: (theme: ThemePreference) => void
  token: string
  onSignOut: () => void
  onSave: (account: Account) => void
  /** Called when a password is set or changed. */
  onPasswordSet?: () => void
  /** Choosing a username after a first Google sign-in, before entering the app. */
  setup?: boolean
  /** Shown under the name, above the profile form. */
  children?: ReactNode
}

const MIN_PASSWORD_LENGTH = 10

async function savePassword(token: string, newPassword: string, currentPassword?: string) {
  await apiRequest('/auth/password/', token, {
    method: 'POST',
    body: JSON.stringify({ new_password: newPassword, ...(currentPassword !== undefined ? { current_password: currentPassword } : {}) }),
  })
}

function PasswordSection({ account, token, onPasswordSet }: { account: Account; token: string; onPasswordSet?: () => void }) {
  const [hasPassword, setHasPassword] = useState(account.has_password !== false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved('')

    try {
      await savePassword(token, next, hasPassword ? current : undefined)
      setSaved(hasPassword ? 'Password changed.' : `Password set. You can now sign in as @${account.username} with it, or keep using Google.`)
      setHasPassword(true)
      setCurrent('')
      setNext('')
      onPasswordSet?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="profile-password" aria-labelledby="profile-password-title">
      <h3 id="profile-password-title"><KeyRound size={16} aria-hidden="true"/>{hasPassword ? 'Change password' : 'Set a password'}</h3>
      {!hasPassword && <p className="personal-profile-note">You sign in with Google. Add a password to also sign in with your username.</p>}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {saved && <StatusMessage kind="success">{saved}</StatusMessage>}

      <form className="personal-profile-form" onSubmit={submit}>
        {/* Lets password managers save the new password against the right account. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={account.username}
          readOnly
          hidden/>

        {hasPassword && (
          <label htmlFor="profile-current-password">
            Current password
            <Input.Password
              id="profile-current-password"
              autoComplete="current-password"
              value={current}
              required
              disabled={busy}
              onChange={event => setCurrent(event.target.value)}/>
          </label>
        )}

        <label htmlFor="profile-new-password">
          {hasPassword ? 'New password' : 'Password'}

          <Input.Password
            id="profile-new-password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={next}
            required
            disabled={busy}
            onChange={event => setNext(event.target.value)}/>
        </label>

        <span className="personal-profile-note">Use at least {MIN_PASSWORD_LENGTH} characters.</span>
        <Button htmlType="submit" loading={busy}>{hasPassword ? 'Change password' : 'Set password'}</Button>
      </form>
    </section>
  )
}

const THEME_OPTIONS = [
  { value: 'system', label: <span className="profile-theme-option"><Monitor size={15} aria-hidden="true"/>Device</span>, title: 'Match your device setting' },
  { value: 'light', label: <span className="profile-theme-option"><Sun size={15} aria-hidden="true"/>Light</span>, title: 'Light' },
  { value: 'dark', label: <span className="profile-theme-option"><Moon size={15} aria-hidden="true"/>Dark</span>, title: 'Dark' },
]

/** Applies the choice right away and saves it to the account, so it follows the user to other devices. */
function AppearanceSection({ token, onSaved }: { token: string; onSaved: (theme: ThemePreference) => void }) {
  const { preference, setPreference } = useTheme()
  const [error, setError] = useState('')

  async function choose(next: ThemePreference) {
    const previous = preference
    setPreference(next)
    setError('')

    try {
      const result = await apiRequest<Account>('/auth/me/', token, { method: 'PATCH', body: JSON.stringify({ theme: next }) })
      onSaved(result.theme ?? next)
    } catch (caught) {
      setPreference(previous)
      setError(caught instanceof Error ? caught.message : 'Could not save your theme.')
    }
  }

  return (
    <section className="profile-appearance" aria-labelledby="profile-appearance-title">
      <h3 id="profile-appearance-title"><Palette size={16} aria-hidden="true"/>Appearance</h3>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <Segmented
        block
        aria-labelledby="profile-appearance-title"
        options={THEME_OPTIONS}
        value={preference}
        onChange={value => void choose(value as ThemePreference)}/>

      <p className="personal-profile-note">Device follows your phone or computer's light and dark setting.</p>
    </section>
  )
}

export function Profile({ account, token, onSignOut, onSave, onPasswordSet, onThemeSaved, setup = false, children }: Props) {
  const [details, setDetails] = useState<ProfileDetails>({
    first_name: account.first_name ?? '',
    last_name: account.last_name ?? '',
    email: account.email ?? '',
    birth_date: account.birth_date ?? null,
    height_cm: account.height_cm ?? null,
    weight_kg: account.weight_kg ?? null,
  })

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)

    try {
      // Save the optional password first, so a rejected password doesn't leave setup half done.
      if (setup && password) await savePassword(token, password)

      const result = await apiRequest<Account>('/auth/me/', token, {
        method: 'PATCH', body: JSON.stringify(setup ? { ...details, username } : details),
      })

      onSave(result)
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your profile.')
    } finally {
      setBusy(false)
    }
  }

  const content = (
    <>
      {!setup && (
        <div className="personal-profile-heading">
          <Avatar size={54}>{(details.first_name || account.username).slice(0, 1).toUpperCase()}</Avatar>
          <div><strong>{[details.first_name, details.last_name].filter(Boolean).join(' ') || account.username}</strong><span>@{account.username}</span></div>
        </div>
      )}

      {children}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <form
        className="personal-profile-form"
        id="personal-profile-form"
        onSubmit={save}
      >
        {setup && (
          <label htmlFor="profile-username">
            Username
            <Input
              id="profile-username"
              autoComplete="username"
              maxLength={150}
              value={username}
              required
              disabled={busy}
              onChange={event => setUsername(event.target.value)}/>
          </label>
        )}

        {setup && account.has_password === false && (
          <label htmlFor="profile-setup-password">
            Password
            {' '}
            <span className="optional">(optional)</span>

            <Input.Password
              id="profile-setup-password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              disabled={busy}
              onChange={event => setPassword(event.target.value)}/>
          </label>
        )}

        {setup && account.has_password === false && (
          <span className="personal-profile-note">
            Set one to also sign in with your username and password. You can add it later in your profile.
          </span>
        )}

        <div className="personal-profile-grid">
          <label htmlFor="profile-first-name">
            First name
            <Input
              id="profile-first-name"
              autoComplete="given-name"
              maxLength={150}
              value={details.first_name}
              disabled={busy}
              onChange={event => setDetails({ ...details, first_name: event.target.value })}/>
          </label>

          <label htmlFor="profile-last-name">
            Last name
            <Input
              id="profile-last-name"
              autoComplete="family-name"
              maxLength={150}
              value={details.last_name}
              disabled={busy}
              onChange={event => setDetails({ ...details, last_name: event.target.value })}/>
          </label>
        </div>

        <label htmlFor="profile-email">
          Email
          <Input
            id="profile-email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={details.email}
            disabled={busy}
            onChange={event => setDetails({ ...details, email: event.target.value })}/>
        </label>

        <h3>Personal details</h3>

        <label htmlFor="profile-birth-date">
          Date of birth
          <Input
            id="profile-birth-date"
            type="date"
            value={details.birth_date ?? ''}
            disabled={busy}
            onChange={event => setDetails({ ...details, birth_date: event.target.value || null })}/>
        </label>

        <div className="personal-profile-grid">
          <label htmlFor="profile-height">
            Height (cm)
            <InputNumber
              id="profile-height"
              min={1}
              max={300}
              precision={2}
              value={details.height_cm}
              disabled={busy}
              onChange={value => setDetails({ ...details, height_cm: value })}/>
          </label>

          <label htmlFor="profile-weight">
            Weight (kg)
            <InputNumber
              id="profile-weight"
              min={1}
              max={999}
              precision={2}
              value={details.weight_kg}
              disabled={busy}
              onChange={value => setDetails({ ...details, weight_kg: value })}/>
          </label>
        </div>

        <p className="personal-profile-note">Personal details are private to your account.</p>

        {!setup && (
          <>
            {saved && <StatusMessage kind="success">Profile saved.</StatusMessage>}

            <Button
              type="primary"
              htmlType="submit"
              loading={busy}
            >
              Save profile
            </Button>
          </>
        )}
      </form>
    </>
  )

  if (setup) return (
    <main className="auth-page">
      <Brand/>

      <Card className="auth-card setup-profile-card">
        <h1>Complete your account</h1>
        <p>Choose the username your friends will use to find you. You can add or update your personal details anytime.</p>
        {content}

        <div className="account-setup-actions">
          <Button
            block
            type="primary"
            size="large"
            form="personal-profile-form"
            htmlType="submit"
            loading={busy}
          >
            Complete setup
          </Button>

          <Button
            type="text"
            disabled={busy}
            onClick={onSignOut}
          >
            Sign out
          </Button>
        </div>
      </Card>
    </main>
  )

  return (
    <section className="profile-page" aria-label="Your profile">
      {content}
      <AppearanceSection token={token} onSaved={theme => onThemeSaved?.(theme)}/>

      <PasswordSection
        account={account}
        token={token}
        onPasswordSet={onPasswordSet}/>

      <Button
        block
        danger
        className="profile-sign-out"
        icon={<LogOut size={16}/>}
        onClick={onSignOut}
      >
        Sign out
      </Button>
    </section>
  )
}
