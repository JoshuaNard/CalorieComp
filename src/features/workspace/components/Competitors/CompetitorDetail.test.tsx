import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fullMarks, goals, participant } from '@/test/competition'
import { CompetitorDetail } from './CompetitorDetail'

const people = [participant('alex', { is_you: true, steps: 700 }), participant('maya', fullMarks)]

function renderDetail(username: string | null, onClose = vi.fn()) {
  const empty = { workouts: [], check_ins: [], friends: [], share_activity: true }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(empty))))

  render(
    <CompetitorDetail
      token="token"
      username={username}
      participants={people}
      goals={goals}
      since="2026-12-13"
      onClose={onClose}/>,
  )

  return onClose
}

describe('CompetitorDetail', () => {
  it("shows a friend's week against yours and closes", async () => {
    const onClose = renderDetail('maya')
    expect(await screen.findByText("maya's week")).toBeInTheDocument()
    expect(screen.getByText('#1 of 2 · 100 points')).toBeInTheDocument()
    expect(screen.getByText('80 pts ahead of you')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Head-to-head' })).toBeInTheDocument()
    expect(await screen.findByText(/No recorded workouts this week/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('leaves out the comparisons on your own week', async () => {
    renderDetail('alex')
    expect(await screen.findByText('Your week')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Head-to-head' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Workouts this week' })).not.toBeInTheDocument()
  })

  it('stays closed when nobody is chosen', () => {
    renderDetail(null)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
