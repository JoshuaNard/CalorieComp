import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuthPage } from '@/features/auth/pages/AuthPage/AuthPage'

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('AuthPage', () => {
  it('completes Google sign-in using the verifier from the originating tab', async () => {
    window.history.replaceState({}, '', '/?google_sign_in=complete')
    sessionStorage.setItem('caloriecomp-google-verifier', 'tab-verifier')
    const fetchMock = vi.fn().mockResolvedValue(response({ token: 'app-token' }))
    vi.stubGlobal('fetch', fetchMock)
    const onAuthenticated = vi.fn()

    try {
      render(<AuthPage onAuthenticated={onAuthenticated}/>)
      await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith('app-token'))
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/google/finish/', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ verifier: 'tab-verifier' }),
      }))
      expect(window.location.search).toBe('?google_health=connected')
      expect(sessionStorage.getItem('caloriecomp-google-verifier')).toBeNull()
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it.each([
    ['health_profile', true],
    ['health_api_disabled', false],
    ['health_unavailable', false],
  ])('offers Health setup only when Google reports an unlinked account (%s)', async (reason, showSetup) => {
    window.history.replaceState({}, '', `/?google_sign_in=${reason}`)

    try {
      render(<AuthPage onAuthenticated={vi.fn()}/>)
      const alert = await screen.findByRole('alert')
      const setupLink = screen.queryByRole('link', { name: 'Set up Google Health' })

      if (showSetup) {
        expect(alert).toHaveTextContent('Set up Google Health to import your data')
        expect(setupLink).toHaveAttribute('href', 'https://fitbit.google.com/auth/signup')
      } else {
        expect(setupLink).not.toBeInTheDocument()
      }
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('registers with the account API and passes the token to its parent', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ token: 'new-token', username: 'jordan' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const onAuthenticated = vi.fn()
    render(<AuthPage onAuthenticated={onAuthenticated}/>)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'jordan' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'j@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password-123' } })
    fireEvent.change(screen.getByLabelText(/invite code/i), { target: { value: ' friends-2027 ' } })
    fireEvent.click(screen.getByRole('button', { name: /create your account/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/register/', expect.objectContaining({ method: 'POST' })))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      username: 'jordan', password: 'long-password-123', email: 'j@example.com', invite_code: 'friends-2027',
    })
    expect(onAuthenticated).toHaveBeenCalledWith('new-token')
  })

  it('logs an existing user in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ token: 'login-token', username: 'jordan' }))
    vi.stubGlobal('fetch', fetchMock)
    const onAuthenticated = vi.fn()
    render(<AuthPage onAuthenticated={onAuthenticated}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'jordan' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in to your account/i }))
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith('login-token'))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login/', expect.objectContaining({ method: 'POST' }))
  })

  it('shows API errors without leaving the sign-in page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: 'Invalid password' }, 401)))
    render(<AuthPage onAuthenticated={vi.fn()}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'jordan' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } })
    fireEvent.click(screen.getByRole('button', { name: /sign in to your account/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid password')
  })
})
