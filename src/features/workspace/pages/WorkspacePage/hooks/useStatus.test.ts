import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useStatus } from './useStatus'

describe('useStatus', () => {
  it('starts idle and keeps what it is told', () => {
    const { result } = renderHook(() => useStatus())
    expect(result.current).toMatchObject({ busy: false, message: '', error: '' })

    act(() => {
      result.current.setBusy(true)
      result.current.setMessage('Synced')
      result.current.setError('Failed')
    })

    expect(result.current).toMatchObject({ busy: true, message: 'Synced', error: 'Failed' })
  })
})
