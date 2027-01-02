import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusMessages } from './StatusMessages'

describe('StatusMessages', () => {
  it('shows a message and an error', () => {
    render(<StatusMessages message="Synced" error="Failed"/>)
    expect(screen.getByText('Synced')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Failed')
  })

  it('shows nothing when there is nothing to say', () => {
    const { container } = render(<StatusMessages message="" error=""/>)
    expect(container).toBeEmptyDOMElement()
  })
})
