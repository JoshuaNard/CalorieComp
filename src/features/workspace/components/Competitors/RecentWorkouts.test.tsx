import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { participant } from '@/test/competition'
import { RecentWorkouts } from './RecentWorkouts'

const workout = { type: 'RUNNING', minutes: 32, calories: null, distance: null }

function renderWith(response: Response) {
  const fetchMock = vi.fn(async () => response)
  vi.stubGlobal('fetch', fetchMock)

  render(
    <RecentWorkouts
      token="token"
      person={participant('maya')}
      since="2026-12-13"/>,
  )

  return fetchMock
}

describe('RecentWorkouts', () => {
  it("lists only this week's workouts", async () => {
    const workouts = [{ ...workout, id: '1', date: '2026-12-14' }, { ...workout, id: '2', date: '2026-12-01', type: 'WALKING' }]
    const fetchMock = renderWith(new Response(JSON.stringify({ workouts })))
    expect(await screen.findByText('Running')).toBeInTheDocument()
    expect(screen.queryByText('Walking')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/friends/activity/maya/'), expect.anything())
  })

  it('says when there are none', async () => {
    renderWith(new Response(JSON.stringify({ workouts: [] })))
    expect(await screen.findByText(/No recorded workouts this week/)).toBeInTheDocument()
  })

  it('explains a private workout list', async () => {
    renderWith(new Response('{}', { status: 403 }))
    expect(await screen.findByText(/maya keeps their workout list private/)).toBeInTheDocument()
  })
})
