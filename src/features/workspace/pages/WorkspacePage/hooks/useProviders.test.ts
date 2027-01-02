import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockApi } from '@/test/api'
import { useProviders } from './useProviders'
import { useStatus } from './useStatus'

function renderProviders() {
  return renderHook(() => {
    const status = useStatus()
    return { status, ...useProviders('token', status) }
  }).result
}

describe('useProviders', () => {
  it.each([
    ['nothing linked', false, { connected: false }, false],
    ['Google Health', true, { connected: false }, true],
    ['Oura', false, { connected: true }, true],
    ['Oura needing to reconnect, even with Google Health linked', true, { connected: true, needs_reconnect: true }, false],
  ])('knows whether it can sync from %s', (_, googleLinked, oura, connected) => {
    const result = renderProviders()
    act(() => result.current.setProviders({ googleLinked, oura: { available: true, ...oura }, mockData: false }))
    expect(result.current.connected).toBe(connected)
  })

  it('shows why a provider could not be reached', async () => {
    mockApi({ 'GET /providers/google-health/connect/': new Error('Google is down'), 'POST /providers/oura/connect/': new Error('Oura is down') })
    const result = renderProviders()
    await act(() => result.current.connectGoogleHealth())
    expect(result.current.status).toMatchObject({ busy: false, error: 'Google is down' })
    await act(() => result.current.connectOura())
    expect(result.current.status).toMatchObject({ busy: false, error: 'Oura is down' })
  })

  it('goes back to Google Health after disconnecting Oura', async () => {
    mockApi({ 'DELETE /providers/oura/': new Response(null, { status: 204 }) })
    const result = renderProviders()
    act(() => result.current.setProviders({ googleLinked: true, oura: { available: true, connected: true, needs_reconnect: true }, mockData: false }))
    await act(() => result.current.disconnectOura())
    expect(result.current.oura).toEqual({ available: true, connected: false })
    expect(result.current.connected).toBe(true)
  })

  it('keeps Oura connected if disconnecting fails', async () => {
    mockApi({ 'DELETE /providers/oura/': new Error('Try later') })
    const result = renderProviders()
    act(() => result.current.setProviders({ googleLinked: false, oura: { available: true, connected: true }, mockData: false }))
    await act(() => result.current.disconnectOura())
    expect(result.current.oura.connected).toBe(true)
    expect(result.current.status.error).toBe('Try later')
  })
})
