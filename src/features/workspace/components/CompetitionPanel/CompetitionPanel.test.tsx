import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompetitionPanel } from './CompetitionPanel'

const days = (values: (number | null)[]) => values.map((steps, index) => ({
  date: `2026-12-${13 + index}`, steps, calories: null, workouts: index === 6 ? 45 : null, sleep: null, distance: null,
}))

const competition = {
  friends: ['maya'], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35, share_progress: false, share_extended_progress: false,
  start: '2026-12-13', end: '2026-12-19',
  participants: [
    { username: 'alex', is_you: true, sharing: true, share_extended_progress: true, steps: 35000, calories: 2000, workouts: 90, sleep: 40, distance: 25,
      check_ins: 2, days: days([4000, 5000, 6000, 12000, 3000, 2000, 3000]) },
    { username: 'maya', is_you: false, sharing: false, share_extended_progress: false, steps: null, calories: null, workouts: null, sleep: null, distance: null,
      check_ins: 0, days: days([null, null, null, null, null, null, null]) },
  ],
  view: { sections: ['summary', 'competitors', 'feed', 'highlights', 'goals', 'daily', 'leaderboard'], feed_scope: 'friends', metric: 'overall' },
}

const feed = {
  share_activity: true, friends: [], workouts: [],
  check_ins: [
    { id: 7, username: 'maya', started_at: '2026-12-19T15:00:00Z', posted_at: '2026-12-19T16:00:00Z', captured_at: '2026-12-19T15:20:00Z', date: '2026-12-19', type: 'RUNNING',
      linked_workout: true, results: { minutes: 32, calories: 310, distance: 5.2 }, results_shared: true, results_source: 'synced', caption: 'Hill repeats' },
    { id: 6, username: 'sam', started_at: '2026-12-18T15:00:00Z', posted_at: '2026-12-18T16:00:00Z', date: '2026-12-18', type: 'STRENGTH_TRAINING',
      linked_workout: false, results: { minutes: 45, calories: null, distance: null }, results_shared: true, results_source: 'manual', caption: '' },
  ],
}

function mockApi(onPut?: (body: Record<string, unknown>) => void, initial: typeof competition = competition) {
  let current = initial

  const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const path = String(input)
    if (path.endsWith('/check-ins/')) return new Response(JSON.stringify({ pending: [], recent_workouts: [] }), { status: 200 })
    if (path.endsWith('/friends/activity/')) return new Response(JSON.stringify(feed), { status: 200 })
    if (path.endsWith('/friends/activity/maya/')) return new Response(JSON.stringify({ workouts: [
      { id: '1-0', username: 'maya', date: '2026-12-19', type: 'RUNNING', minutes: 32, calories: 310, distance: 5.2 },
      { id: '2-0', username: 'maya', date: '2026-12-01', type: 'WALKING', minutes: 20, calories: 90, distance: 1.5 },
    ] }), { status: 200 })
    if (path.includes('/photo/')) return new Response('', { status: 404 })

    if (options?.method === 'PUT') {
      const body = JSON.parse(String(options.body))
      onPut?.(body)
      current = { ...current, ...body, view: body.view ?? current.view }
    }

    return new Response(JSON.stringify(current), { status: 200 })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('CompetitionPanel', () => {
  it('loads the leaderboard and saves progress sharing preferences', async () => {
    const fetchMock = mockApi()
    render(<CompetitionPanel token="token" friends={[{ username: 'maya' }]}/>)
    expect(await screen.findByRole('heading', { name: 'Weekly progress' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Your weekly progress' }).querySelector('.competition-rings-score')).toBeNull()
    fireEvent.click(within(screen.getByRole('group', { name: 'Leaderboard metric' })).getByRole('button', { name: /^Steps$/ }))
    const board = within(screen.getByRole('region', { name: 'Competition leaderboard' }))
    expect(board.getByText('35,000 steps')).toBeInTheDocument()
    expect(board.getByText('Sharing is off')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Goals & friends' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /share my seven-day step total/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Save competition' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/competition/', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ friends: ['maya'], step_goal: 70000, calorie_goal: 3500, workout_goal: 150, sleep_goal: 49, distance_goal: 35, share_progress: true, share_extended_progress: false }),
    })))
  })

  it('shows daily pace and highlights from the weekly breakdown', async () => {
    mockApi()
    render(<CompetitionPanel token="token" friends={[{ username: 'maya' }]}/>)
    const pace = await screen.findByRole('table', { name: 'Daily steps' })
    expect(within(pace).getAllByRole('row')).toHaveLength(3)
    expect(within(pace).getByText('12K')).toBeInTheDocument()
    expect(within(pace).getAllByTitle('Not shared')).toHaveLength(7)
    const highlights = screen.getByRole('region', { name: 'Highlights' })
    expect(within(highlights).getByText('1/7')).toBeInTheDocument()
    expect(within(highlights).getByText('Best steps day')).toBeInTheDocument()
  })

  it('swipes through workout posts with their attached workout results', async () => {
    mockApi()
    render(<CompetitionPanel
      token="token"
      username="alex"
      friends={[{ username: 'maya' }]}/>)
    const feedRegion = await screen.findByRole('region', { name: 'Workout feed' })
    expect(await within(feedRegion).findByText('Hill repeats')).toBeInTheDocument()
    expect(feedRegion.querySelectorAll('time[datetime="2026-12-19T15:20:00Z"]').length).toBeGreaterThanOrEqual(2)
    expect(within(feedRegion).getAllByText(/Dec 19 · /).length).toBeGreaterThan(0)
    expect(within(feedRegion).getByText('1 / 2')).toBeInTheDocument()
    expect(within(feedRegion).getByText('Running')).toBeInTheDocument()
    expect(within(feedRegion).getByText('Synced')).toBeInTheDocument()
    expect(within(feedRegion).getByText('310')).toBeInTheDocument()
    fireEvent.click(within(feedRegion).getByRole('button', { name: 'Next post' }))
    expect(within(feedRegion).getByText('2 / 2')).toBeInTheDocument()
    expect(within(feedRegion).getByText('Strength training')).toBeInTheDocument()
    expect(within(feedRegion).getByText('Logged')).toBeInTheDocument()
  })

  it('saves a customized layout and limits the feed to competitors', async () => {
    const puts: Record<string, unknown>[] = []
    mockApi(body => puts.push(body))
    render(<CompetitionPanel
      token="token"
      username="alex"
      friends={[{ username: 'maya' }]}/>)
    await screen.findByRole('heading', { name: 'Leaderboard' })
    fireEvent.click(screen.getByRole('button', { name: 'Customize competition' }))
    const dialog = await screen.findByRole('dialog', { name: 'Customize competition' })
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Show Highlights' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move Leaderboard up' }))
    fireEvent.click(within(dialog).getByText('Competitors only'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save layout' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].view).toEqual({ sections: ['summary', 'competitors', 'feed', 'goals', 'leaderboard', 'daily'], feed_scope: 'competitors', metric: 'overall' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Highlights' })).not.toBeInTheDocument())
    const order = Array.from(document.querySelectorAll('[data-section]')).map(node => node.getAttribute('data-section'))
    expect(order).toEqual(['summary', 'competitors', 'feed', 'goals', 'leaderboard', 'daily'])
    const feedRegion = screen.getByRole('region', { name: 'Workout feed' })
    expect(await within(feedRegion).findByText('Hill repeats')).toBeInTheDocument()
    expect(within(feedRegion).queryByText('Strength training')).not.toBeInTheDocument()
  })

  it('shows each friend in the competition and opens a head-to-head view of their week', async () => {
    const sharing = {
      ...competition,
      participants: [competition.participants[0], {
        ...competition.participants[1], sharing: true, share_extended_progress: true, steps: 52000, calories: 2400, workouts: 120, sleep: 45, distance: 30,
        check_ins: 3, days: days([9000, 8000, 7000, 6000, 8000, 9000, 5000]),
      }],
    }

    mockApi(undefined, sharing)
    render(<CompetitionPanel
      token="token"
      username="alex"
      friends={[{ username: 'maya' }]}/>)
    const cards = await screen.findByRole('region', { name: 'Competitors' })
    const card = within(cards).getByRole('button', { name: "Open maya's competition details" })
    expect(within(card).getByText('#1 overall · 80 pts')).toBeInTheDocument()
    expect(within(card).getByText('52K')).toBeInTheDocument()
    expect(within(card).getByText(/pts ahead of you$/)).toBeInTheDocument()
    fireEvent.click(card)

    const dialog = await screen.findByRole('dialog', { name: "maya's week" })
    const h2h = within(dialog).getByRole('region', { name: 'Head-to-head' })
    expect(within(h2h).getByText('They lead by 17,000 steps')).toBeInTheDocument()
    const daily = within(dialog).getByRole('region', { name: 'Daily comparison' })
    expect(within(daily).getByTitle(/: 9,000 steps · you 4,000$/)).toBeInTheDocument()
    const workouts = within(dialog).getByRole('region', { name: 'Workouts this week' })
    expect(await within(workouts).findByText('32 min · 310 kcal · 5.2 km')).toBeInTheDocument()
    expect(within(workouts).queryByText('Walking')).not.toBeInTheDocument()
    const posts = within(dialog).getByRole('region', { name: "maya's posts" })
    expect(await within(posts).findByText('Hill repeats')).toBeInTheDocument()
    expect(within(posts).queryByText('Strength training')).not.toBeInTheDocument()
  })

  it('opens a competitor from the leaderboard and hides metrics they do not share', async () => {
    mockApi()
    render(<CompetitionPanel
      token="token"
      username="alex"
      friends={[{ username: 'maya' }]}/>)
    const board = await screen.findByRole('region', { name: 'Competition leaderboard' })
    fireEvent.click(within(board).getByTitle("View maya's week"))
    const dialog = await screen.findByRole('dialog', { name: "maya's week" })
    expect(within(dialog).getAllByText('Private')).toHaveLength(5)
    expect(within(dialog).getAllByText('Not shared')).toHaveLength(5)
    expect(within(dialog).getByText(/maya isn't sharing steps/)).toBeInTheDocument()
  })

  it('ignores layout sections this version does not know instead of crashing', async () => {
    mockApi(undefined, { ...competition, view: { ...competition.view, sections: ['summary', 'from-the-future', 'leaderboard'] } })
    render(<CompetitionPanel token="token" friends={[{ username: 'maya' }]}/>)
    expect(await screen.findByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument()
    expect(Array.from(document.querySelectorAll('[data-section]')).map(node => node.getAttribute('data-section'))).toEqual(['summary', 'leaderboard'])
    fireEvent.click(screen.getByRole('button', { name: 'Customize competition' }))
    expect(await screen.findByRole('dialog', { name: 'Customize competition' })).toBeInTheDocument()
  })

  describe('while customizing', () => {
    const highlights = () => screen.getByLabelText('Show Highlights')

    async function hideHighlights() {
      fireEvent.click(await screen.findByLabelText('Customize competition'))
      fireEvent.click(await screen.findByLabelText('Show Highlights'))
      expect(highlights()).not.toBeChecked()
    }

    it('keeps unsaved changes and shows the error when saving fails', async () => {
      const api = mockApi()
      render(<CompetitionPanel token="token" friends={[]}/>)
      await hideHighlights()
      api.mockImplementation(async () => new Response(JSON.stringify({ error: 'Could not save the layout' }), { status: 503 }))
      fireEvent.click(screen.getByText('Save layout'))
      expect(await screen.findByText('Could not save the layout')).toBeInTheDocument()
      expect(highlights()).not.toBeChecked()
    })

    it('keeps unsaved changes when a sync reloads the competition', async () => {
      const api = mockApi()
      const loads = () => api.mock.calls.filter(([path]) => String(path).endsWith('/competition/')).length

      const { rerender } = render(
        <CompetitionPanel
          token="token"
          friends={[]}
          refreshVersion={0}/>,
      )

      await hideHighlights()

      rerender(
        <CompetitionPanel
          token="token"
          friends={[]}
          refreshVersion={1}/>,
      )

      await waitFor(() => expect(loads()).toBe(2))
      await waitFor(() => expect(screen.getByLabelText('Refresh competition')).toBeEnabled())
      expect(highlights()).not.toBeChecked()
    })

    it('starts again from the saved layout after cancelling', async () => {
      mockApi()
      render(<CompetitionPanel token="token" friends={[]}/>)
      await hideHighlights()
      fireEvent.click(screen.getByText('Cancel'))
      fireEvent.click(screen.getByLabelText('Customize competition'))
      await waitFor(() => expect(highlights()).toBeChecked())
    })
  })
})
