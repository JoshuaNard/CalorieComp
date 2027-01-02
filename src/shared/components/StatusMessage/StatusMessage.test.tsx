import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusMessage } from '@/shared/components/StatusMessage/StatusMessage'

describe('StatusMessage', () => {
  it('announces successful status politely', () => {
    render(<StatusMessage kind="success">Saved.</StatusMessage>)
    expect(screen.getByRole('status')).toHaveTextContent('Saved.')
  })

  it('announces errors assertively', () => {
    render(<StatusMessage kind="error">Could not load.</StatusMessage>)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load.')
  })
})
