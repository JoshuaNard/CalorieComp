import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fullMarks, goals, participant } from '@/test/competition'
import { CompetitorCards } from './CompetitorCards'

const you = participant('alex', { is_you: true })

describe('CompetitorCards', () => {
  it('lists friends by score, then name, with those who have no data last', () => {
    const people = [you, participant('zoe'), participant('ben', { steps: 70 }), participant('abe', { steps: 70 }), participant('maya', fullMarks)]

    render(
      <CompetitorCards
        participants={people}
        goals={goals}
        onOpen={vi.fn()}
        onAdd={vi.fn()}/>,
    )

    const names = screen.getAllByRole('button', { name: /^Open/ }).map(card => card.getAttribute('aria-label')!.split(' ')[1])
    expect(names).toEqual(["maya's", "abe's", "ben's", "zoe's"])
  })

  it('invites you to add friends when there are none', () => {
    const onAdd = vi.fn()

    render(
      <CompetitorCards
        participants={[you]}
        goals={goals}
        onOpen={vi.fn()}
        onAdd={onAdd}/>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add friends' }))
    expect(onAdd).toHaveBeenCalledOnce()
  })
})
