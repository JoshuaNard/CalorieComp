import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TabBarItem } from './TabBarItem'

describe('TabBarItem', () => {
  it('marks the current tab and can be pressed', () => {
    const onClick = vi.fn()

    render(
      <TabBarItem
        label="Friends"
        description="Friends, 2 pending requests"
        icon={null}
        current
        onClick={onClick}/>,
    )

    const tab = screen.getByRole('button', { name: 'Friends, 2 pending requests' })
    expect(tab).toHaveAttribute('aria-current', 'page')
    fireEvent.click(tab)
    expect(onClick).toHaveBeenCalledOnce()
  })
})
