import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OuraCard } from '@/features/workspace/components/OuraCard/OuraCard'

describe('OuraCard', () => {
  it('stays hidden when the server is not set up for Oura', () => {
    const { container } = render(<OuraCard
      status={{ available: false, connected: false }}
      googleLinked
      onConnect={vi.fn()}
      onDisconnect={vi.fn()}
      onSync={vi.fn()}
      syncLabel="Sync today"/>)

    expect(container).toBeEmptyDOMElement()
  })

  it('offers to reconnect when Oura access has expired', () => {
    const onConnect = vi.fn()
    render(<OuraCard
      status={{ available: true, connected: true, needs_reconnect: true }}
      googleLinked={false}
      onConnect={onConnect}
      onDisconnect={vi.fn()}
      onSync={vi.fn()}
      syncLabel="Sync today"/>)
    expect(screen.getByText('Reconnect needed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sync today' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(onConnect).toHaveBeenCalledOnce()
  })

  it('asks before disconnecting', async () => {
    const onDisconnect = vi.fn()
    render(<OuraCard
      status={{ available: true, connected: true }}
      googleLinked
      onConnect={vi.fn()}
      onDisconnect={onDisconnect}
      onSync={vi.fn()}
      syncLabel="Sync today"/>)
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByText('CalorieComp will go back to using Google Health.')).toBeInTheDocument()
    expect(onDisconnect).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' }).at(-1)!)
    expect(onDisconnect).toHaveBeenCalledOnce()
  })
})
