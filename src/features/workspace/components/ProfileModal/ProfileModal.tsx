import { Avatar, Button, Card, Input, InputNumber, Modal } from 'antd'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest } from '@/shared/api/client'
import Brand from '@/shared/components/Brand/Brand'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import type { Account, ProfileDetails } from '@/features/workspace/types'
import './ProfileModal.css'

type Props = {
  account: Account
  token: string
  onClose: () => void
  onSave: (account: Account) => void
  setup?: boolean
}

function ProfileModal({ account, token, onClose, onSave, setup = false }: Props) {
  const [details, setDetails] = useState<ProfileDetails>({
    first_name: account.first_name ?? '',
    last_name: account.last_name ?? '',
    email: account.email ?? '',
    birth_date: account.birth_date ?? null,
    height_cm: account.height_cm ?? null,
    weight_kg: account.weight_kg ?? null,
  })
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await apiRequest<Account>('/auth/me/', token, {
        method: 'PATCH', body: JSON.stringify(setup ? { ...details, username } : details),
      })
      onSave(result)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your profile.')
    } finally {
      setBusy(false)
    }
  }

  const content = <>
    {!setup && <div className="personal-profile-heading">
      <Avatar size={54}>{(details.first_name || account.username).slice(0, 1).toUpperCase()}</Avatar>
      <div><strong>{[details.first_name, details.last_name].filter(Boolean).join(' ') || account.username}</strong><span>@{account.username}</span></div>
    </div>}
    {error && <StatusMessage kind="error">{error}</StatusMessage>}
    <form className="personal-profile-form" id="personal-profile-form" onSubmit={save}>
      {setup && <label htmlFor="profile-username">Username
        <Input id="profile-username" autoComplete="username" maxLength={150} value={username} required disabled={busy}
          onChange={event => setUsername(event.target.value)}/>
      </label>}
      <div className="personal-profile-grid">
        <label htmlFor="profile-first-name">First name
          <Input id="profile-first-name" autoComplete="given-name" maxLength={150} value={details.first_name} disabled={busy}
            onChange={event => setDetails({ ...details, first_name: event.target.value })}/>
        </label>
        <label htmlFor="profile-last-name">Last name
          <Input id="profile-last-name" autoComplete="family-name" maxLength={150} value={details.last_name} disabled={busy}
            onChange={event => setDetails({ ...details, last_name: event.target.value })}/>
        </label>
      </div>
      <label htmlFor="profile-email">Email
        <Input id="profile-email" type="email" autoComplete="email" maxLength={254} value={details.email} disabled={busy}
          onChange={event => setDetails({ ...details, email: event.target.value })}/>
      </label>
      <h3>Personal details</h3>
      <label htmlFor="profile-birth-date">Date of birth
        <Input id="profile-birth-date" type="date" value={details.birth_date ?? ''} disabled={busy}
          onChange={event => setDetails({ ...details, birth_date: event.target.value || null })}/>
      </label>
      <div className="personal-profile-grid">
        <label htmlFor="profile-height">Height (cm)
          <InputNumber id="profile-height" min={1} max={300} precision={2} value={details.height_cm} disabled={busy}
            onChange={value => setDetails({ ...details, height_cm: value })}/>
        </label>
        <label htmlFor="profile-weight">Weight (kg)
          <InputNumber id="profile-weight" min={1} max={999} precision={2} value={details.weight_kg} disabled={busy}
            onChange={value => setDetails({ ...details, weight_kg: value })}/>
        </label>
      </div>
      <p className="personal-profile-note">Personal details are private to your account.</p>
    </form>
  </>

  if (setup) return <main className="auth-page">
    <Brand/>
    <Card className="auth-card setup-profile-card">
      <h1>Complete your account</h1>
      <p>Choose the username your friends will use to find you. You can add or update your personal details anytime.</p>
      {content}
      <div className="account-setup-actions">
        <Button block type="primary" size="large" form="personal-profile-form" htmlType="submit" loading={busy}>Complete setup</Button>
        <Button type="text" disabled={busy} onClick={onClose}>Sign out</Button>
      </div>
    </Card>
  </main>

  return <Modal className="workspace-modal" title="Your profile" open onCancel={onClose} okText="Save profile" confirmLoading={busy}
    okButtonProps={{ form: 'personal-profile-form', htmlType: 'submit' }} cancelButtonProps={{ disabled: busy }}
    mask={{ closable: !busy }} closable={!busy} keyboard={!busy}>
    {content}
  </Modal>
}

export default ProfileModal
