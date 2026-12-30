import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import WorkoutTracker from './WorkoutTracker'
import { canResume, elapsedLabel, lengthLabel, toField } from './workoutTimes'
import type { Workout } from './workoutTimes'

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const finished = (changes: Partial<Workout> = {}): Workout =>
  ({ id: 1, type: 'RUNNING', started_at: ago(55), ended_at: ago(10), ended_by: 'user', ...changes })

/** A small stand-in for the server, holding one workout. */
function server(initial: Workout | null) {
  const state = { workout: initial, failWith: '' }
  const calls: { path: string; method: string; body?: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, options: RequestInit = {}) => {
    const path = String(input).replace('/api/workouts/', '')
    const method = options.method ?? 'GET'
    if (method !== 'GET') {
      calls.push({ path, method, body: options.body && JSON.parse(String(options.body)) })
      if (state.failWith) return new Response(JSON.stringify({ error: state.failWith }), { status: 400 })
      if (path === '') state.workout = { id: 2, type: 'WORKOUT', started_at: ago(0), ended_at: null, ended_by: null }
      else if (path.endsWith('end/')) state.workout = { ...state.workout!, ended_at: ago(0), ended_by: 'user' }
      else if (path.endsWith('resume/')) state.workout = { ...state.workout!, ended_at: null, ended_by: null }
      else if (method === 'PATCH') state.workout = { ...state.workout!, ...calls[calls.length - 1].body as object }
      else { state.workout = null; return new Response(null, { status: 204 }) }
      return new Response(JSON.stringify(state.workout))
    }
    const current = state.workout
    return new Response(JSON.stringify({ active: current?.ended_at ? null : current, recent: current?.ended_at ? [current] : [] }))
  }))
  return { state, calls }
}

const button = (name: string | RegExp) => screen.findByRole('button', { name })

describe('WorkoutTracker', () => {
  afterEach(() => vi.useRealTimers())

  it('begins and ends a workout with one tap each', async () => {
    const { calls } = server(null)
    render(<WorkoutTracker token="token"/>)
    const begin = await button(/begin workout/i)
    await waitFor(() => expect(begin).toBeEnabled())
    fireEvent.click(begin)
    expect(await screen.findByText('Workout in progress')).toBeInTheDocument()
    fireEvent.click(await button(/end workout/i))
    expect(await button(/begin workout/i)).toBeInTheDocument()
    expect(calls.map(call => call.path)).toEqual(['', '2/end/'])
  })

  it('counts up from the start time', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    server(finished({ started_at: ago(62), ended_at: null, ended_by: null }))
    render(<WorkoutTracker token="token"/>)
    expect(await screen.findByRole('timer')).toHaveTextContent('1:02:00')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByRole('timer')).toHaveTextContent('1:02:05')
  })

  it('shows after a sync that heart rate ended the workout, and can resume it', async () => {
    const { state, calls } = server(finished({ ended_at: null, ended_by: null }))
    const { rerender } = render(<WorkoutTracker token="token" refreshVersion={0}/>)
    await screen.findByRole('timer')
    state.workout = finished({ ended_by: 'heart_rate' })
    rerender(<WorkoutTracker token="token" refreshVersion={1}/>)
    expect(await screen.findByText(/ended automatically/i)).toBeInTheDocument()
    expect(screen.getByText('Running · 45 min')).toBeInTheDocument()
    fireEvent.click(await button(/resume/i))
    expect(await screen.findByRole('timer')).toBeInTheDocument()
    expect(calls).toEqual([expect.objectContaining({ path: '1/resume/', method: 'POST' })])
  })

  it('saves only the edited time, and keeps the editor open with the reason if it is refused', async () => {
    const { state, calls } = server(finished())
    render(<WorkoutTracker token="token"/>)
    fireEvent.click(await button('Edit last workout'))
    const end = toField(ago(20))
    fireEvent.change(await screen.findByLabelText('Ended'), { target: { value: end } })
    state.failWith = 'A workout must end after it starts.'
    fireEvent.click(await button('Save'))
    expect(await screen.findByText(state.failWith)).toBeInTheDocument()
    state.failWith = ''
    fireEvent.click(await button('Save'))
    await waitFor(() => expect(screen.queryByLabelText('Ended')).not.toBeInTheDocument())
    expect(calls[1]).toEqual({ path: '1/', method: 'PATCH', body: { ended_at: new Date(end).toISOString() } })
  }, 10000)

  it('deletes only after confirming', async () => {
    const { calls } = server(finished())
    render(<WorkoutTracker token="token"/>)
    fireEvent.click(await button('Edit last workout'))
    fireEvent.click(await button('Delete workout'))
    expect(calls).toEqual([])
    fireEvent.click(await button('Delete'))
    await waitFor(() => expect(calls).toEqual([expect.objectContaining({ path: '1/', method: 'DELETE' })]))
    await waitFor(() => expect(screen.queryByText(/Running/)).not.toBeInTheDocument())
  }, 10000)
})

describe('workout times', () => {
  it('formats running time and length', () => {
    const start = '2026-03-10T18:00:00Z'
    expect(elapsedLabel(start, Date.parse('2026-03-10T18:04:05Z'))).toBe('4:05')
    // A device clock slightly behind the server's never shows a negative time.
    expect(elapsedLabel(start, Date.parse('2026-03-10T17:59:58Z'))).toBe('0:00')
    expect(lengthLabel(start, '2026-03-10T18:00:20Z')).toBe('Under a minute')
    expect(lengthLabel(start, '2026-03-10T19:00:00Z')).toBe('1 h')
    expect(lengthLabel(start, '2026-03-10T19:05:00Z')).toBe('1 h 5 min')
  })

  it('offers to resume only a recently ended workout', () => {
    expect(canResume(finished(), Date.now())).toBe(true)
    expect(canResume(finished({ ended_at: ago(241) }), Date.now())).toBe(false)
  })
})
