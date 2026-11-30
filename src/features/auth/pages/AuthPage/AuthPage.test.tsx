import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AuthPage from '@/features/auth/pages/AuthPage/AuthPage'

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('AuthPage', () => {
  it('registers with the account API and passes the token to its parent', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ token: 'new-token', username: 'jordan' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const onAuthenticated = vi.fn()
    render(<AuthPage onAuthenticated={onAuthenticated}/>)
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'jordan' } })
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'j@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: /create your account/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/register/', expect.objectContaining({ method: 'POST' })))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ username: 'jordan', password: 'long-password-123', email: 'j@example.com' })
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
