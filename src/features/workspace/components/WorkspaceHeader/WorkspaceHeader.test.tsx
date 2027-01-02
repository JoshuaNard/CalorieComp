import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WorkspaceHeader } from './WorkspaceHeader'

describe('WorkspaceHeader', () => {
  it('shows the app name', () => {
    render(<WorkspaceHeader/>)
    expect(screen.getByRole('banner')).toHaveTextContent('caloriecomp')
  })
})
