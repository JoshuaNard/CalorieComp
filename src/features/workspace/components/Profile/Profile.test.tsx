import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '@/shared/theme/ThemeProvider/ThemeProvider'
import { Profile } from './Profile'

describe('Profile', () => {
  it('saves account and personal information through the profile endpoint', async () => {
    const account = {
      username: 'jordan', first_name: '', last_name: '', email: 'j@example.com',
      birth_date: null, height_cm: null, weight_kg: null,
    }

    const updated = { ...account, first_name: 'Jordan', birth_date: '1995-04-15', height_cm: 178 }
    const onSave = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Profile
      account={account}
      token="user-token"
      onSave={onSave}
      onSignOut={vi.fn()}/>)
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Jordan' } })
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1995-04-15' } })
    fireEvent.change(screen.getByLabelText('Height (cm)'), { target: { value: '178' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(updated))
    expect(screen.getByText('Profile saved.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me/', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({
        first_name: 'Jordan', last_name: '', email: 'j@example.com',
        birth_date: '1995-04-15', height_cm: 178, weight_kg: null,
      }),
    }))
  })

  const googleAccount = {
    username: 'maya', first_name: '', last_name: '', email: '', birth_date: null, height_cm: null, weight_kg: null,
    has_password: false,
  }

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

  it('lets a Google sign-in account set a first password from the profile', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ has_password: true }))
    vi.stubGlobal('fetch', fetchMock)
    const onPasswordSet = vi.fn()
    render(<Profile
      account={googleAccount}
      token="user-token"
      onSave={vi.fn()}
      onSignOut={vi.fn()}
      onPasswordSet={onPasswordSet}/>)
    expect(screen.getByRole('heading', { name: 'Set a password' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }))
    await waitFor(() => expect(onPasswordSet).toHaveBeenCalledOnce())
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/password/', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ new_password: 'a-long-password' }),
    }))
    expect(screen.getByText(/You can now sign in as @maya/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeInTheDocument()
  })

  it('asks for the current password before changing an existing one', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ has_password: true }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Profile
      account={{ ...googleAccount, has_password: true }}
      token="user-token"
      onSave={vi.fn()}
      onSignOut={vi.fn()}/>)
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-long-password' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/password/', expect.objectContaining({
      body: JSON.stringify({ new_password: 'new-long-password', current_password: 'old-long-password' }),
    })))
  })

  it('sets the optional password before finishing Google account setup', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ok({ has_password: true }))
      .mockResolvedValueOnce(ok({ ...googleAccount, username: 'maya-fit', has_password: true }))

    vi.stubGlobal('fetch', fetchMock)
    const onSave = vi.fn()
    render(<Profile
      account={{ ...googleAccount, needs_username: true }}
      token="user-token"
      setup
      onSave={onSave}
      onSignOut={vi.fn()}/>)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'maya-fit' } })
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'a-long-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Complete setup' }))
    await waitFor(() => expect(onSave).toHaveBeenCalled())
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual(['/api/auth/password/', '/api/auth/me/'])
  })

  it('switches to dark mode right away and saves it to the account', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ ...googleAccount, theme: 'dark' }))
    vi.stubGlobal('fetch', fetchMock)
    const onThemeSaved = vi.fn()
    render(<ThemeProvider>
      <Profile
        account={googleAccount}
        token="user-token"
        onSave={vi.fn()}
        onSignOut={vi.fn()}
        onThemeSaved={onThemeSaved}/>
    </ThemeProvider>)
    fireEvent.click(screen.getByText('Dark'))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    await waitFor(() => expect(onThemeSaved).toHaveBeenCalledWith('dark'))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me/', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ theme: 'dark' }) }))
    expect(window.localStorage.getItem('caloriecomp-theme')).toBe('dark')
  })

  it('goes back to the previous theme when saving it fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Server unavailable.' }), { status: 500 })))
    render(<ThemeProvider>
      <Profile
        account={googleAccount}
        token="user-token"
        onSave={vi.fn()}
        onSignOut={vi.fn()}/>
    </ThemeProvider>)
    fireEvent.click(screen.getByText('Dark'))
    expect(await screen.findByText('Server unavailable.')).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('signs out', () => {
    const onSignOut = vi.fn()

    render(
      <Profile
        account={googleAccount}
        token="user-token"
        onSave={vi.fn()}
        onSignOut={onSignOut}/>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
