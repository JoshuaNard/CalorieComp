import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ConnectHealth } from './ConnectHealth'

function renderConnect(ouraAvailable: boolean, error = '') {
  const actions = { onConnectGoogle: vi.fn(), onConnectOura: vi.fn(), onSignOut: vi.fn() }

  render(
    <ConnectHealth
      name="Jordan"
      ouraAvailable={ouraAvailable}
      busy={false}
      error={error}
      {...actions}/>,
  )

  return actions
}

describe('ConnectHealth', () => {
  it('offers only Google Health when Oura is not set up', () => {
    const { onConnectGoogle, onSignOut } = renderConnect(false)
    expect(screen.getByRole('heading', { name: 'Connect Google Health' })).toBeInTheDocument()
    expect(screen.getByText(/^Welcome, Jordan\. Link the Google account you use/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Oura' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Link Google Health' }))
    expect(onConnectGoogle).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it('offers Oura too when it is set up, and shows a failure', () => {
    const { onConnectOura } = renderConnect(true, 'Oura is down')
    expect(screen.getByRole('heading', { name: 'Connect your health data' })).toBeInTheDocument()
    expect(screen.getByText('Oura is down')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect Oura' }))
    expect(onConnectOura).toHaveBeenCalledOnce()
  })
})
