import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ProfileModal from './ProfileModal'

describe('ProfileModal', () => {
  it('saves account and personal information through the profile endpoint', async () => {
    const account = {
      username: 'jordan', first_name: '', last_name: '', email: 'j@example.com',
      birth_date: null, height_cm: null, weight_kg: null,
    }
    const updated = { ...account, first_name: 'Jordan', birth_date: '1995-04-15', height_cm: 178 }
    const onSave = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<ProfileModal account={account} token="user-token" onSave={onSave} onClose={vi.fn()}/>)
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Jordan' } })
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1995-04-15' } })
    fireEvent.change(screen.getByLabelText('Height (cm)'), { target: { value: '178' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(updated))
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me/', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({
        first_name: 'Jordan', last_name: '', email: 'j@example.com',
        birth_date: '1995-04-15', height_cm: 178, weight_kg: null,
      }),
    }))
  })
})
