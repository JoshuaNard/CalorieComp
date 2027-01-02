import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OuraStatus } from '@/features/workspace/types'
import type { ProviderLinks } from '../hooks/useProviders'
import type { Status } from '../hooks/useStatus'
import { HealthSources } from './HealthSources'

const status: Status = { busy: false, message: 'Synced', error: '', setBusy: vi.fn(), setMessage: vi.fn(), setError: vi.fn() }

function renderSources(oura: OuraStatus) {
  const onSync = vi.fn()

  const providers: ProviderLinks = {
    googleLinked: true,
    oura,
    mockData: false,
    connected: true,
    setProviders: vi.fn(),
    connectGoogleHealth: vi.fn(),
    connectOura: vi.fn(),
    disconnectOura: vi.fn(),
  }

  render(
    <HealthSources
      providers={providers}
      status={status}
      onSync={onSync}/>,
  )

  return { providers, onSync }
}

describe('HealthSources', () => {
  it('offers both sources until Oura is connected', () => {
    const { providers, onSync } = renderSources({ available: true, connected: false })
    expect(screen.getByText('Synced')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Google Health' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect Oura' }))
    expect(providers.connectOura).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    expect(onSync).toHaveBeenCalledOnce()
  })

  it('hides Google Health while Oura replaces it', () => {
    renderSources({ available: true, connected: true })
    expect(screen.queryByRole('heading', { name: 'Google Health' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
  })
})
