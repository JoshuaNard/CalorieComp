import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GoogleHealthCard } from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'

describe('GoogleHealthCard', () => {
  it('offers Google account connection while disconnected', () => {
    const onConnect = vi.fn()
    render(<GoogleHealthCard
      connected={false}
      onConnect={onConnect}
      onSync={vi.fn()}/> )
    fireEvent.click(screen.getByRole('button', { name: /connect google account/i }))
    expect(onConnect).toHaveBeenCalledOnce()
  })

  it('offers a sync action after Google Health is connected', () => {
    const onSync = vi.fn()
    render(<GoogleHealthCard
      connected
      onConnect={vi.fn()}
      onSync={onSync}/> )
    fireEvent.click(screen.getByRole('button', { name: /sync last 7 days/i }))
    expect(onSync).toHaveBeenCalledOnce()
  })

  it('disables provider actions while busy', () => {
    render(<GoogleHealthCard
      connected
      busy
      onConnect={vi.fn()}
      onSync={vi.fn()}/> )
    expect(screen.getByRole('button', { name: /sync last 7 days/i })).toBeDisabled()
  })
})
