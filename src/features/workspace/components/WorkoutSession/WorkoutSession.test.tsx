import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useCallback, useState } from 'react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Workout } from '@/features/workspace/components/WorkoutCheckIn/types'
import { WorkoutSession } from './WorkoutSession'
import { canResume, elapsedLabel, toField } from './workoutTimes'

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

const running = (changes: Partial<Workout> = {}): Workout => ({
  id: 1, type: 'BASKETBALL', started_at: ago(30), ended_at: null, ended_by: null, paused_at: null, paused_seconds: 0, stats: null, ...changes,
})

const stats = {
  steps: 2400, calories: 180.4, distance: 1.52, heart_rate: { latest: 128, latest_at: ago(2), average: 117, max: 151 }, updated_at: ago(0),
}

type HarnessProps = Omit<ComponentProps<typeof WorkoutSession>, 'open' | 'onOpenChange'>

/** Stands in for the page, whose tab bar opens the workout in progress. */
function Harness({ onActiveChange, ...props }: HarnessProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(false)

  const changeActive = useCallback((workout: Workout | null) => {
    setActive(workout !== null)
    onActiveChange?.(workout)
  }, [onActiveChange])

  return (
    <>
      {active && !open && <button type="button" onClick={() => setOpen(true)}>View workout</button>}

      <WorkoutSession
        {...props}
        open={open}
        onOpenChange={setOpen}
        onActiveChange={changeActive}/>
    </>
  )
}

/** A small stand-in for the server, holding one workout. */
function server(initial: Workout | null) {
  const state = { workout: initial, fetches: 0, statsFail: false }
  const calls: { path: string; body?: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, options: RequestInit = {}) => {
    const path = String(input).replace('/api/workouts/', '')
    const workout = state.workout
    if (!options.method) return new Response(JSON.stringify({ active: workout?.ended_at ? null : workout, recent: workout?.ended_at ? [workout] : [] }))

    if (path.endsWith('stats/')) {
      state.fetches++
      return new Response(JSON.stringify({ ...workout, stats: state.statsFail ? null : stats, stats_failed: state.statsFail }))
    }

    calls.push({ path, body: options.body && JSON.parse(String(options.body)) })
    if (options.method === 'DELETE') { state.workout = null; return new Response(null, { status: 204 }) }

    const changes = path.endsWith('pause/') ? { paused_at: ago(0) }
      : path.endsWith('resume/') ? { paused_at: null, ended_at: null, ended_by: null }
        : path.endsWith('end/') ? { ended_at: ago(0), ended_by: 'user' as const } : calls[calls.length - 1].body as object

    state.workout = { ...workout!, ...changes }
    return new Response(JSON.stringify(state.workout))
  }))
  return { state, calls }
}

const button = (name: string | RegExp) => screen.findByRole('button', { name })

describe('WorkoutSession', () => {
  afterEach(() => vi.useRealTimers())

  it('shows nothing without a workout', async () => {
    server(null)
    const { container } = render(<Harness token="token"/>)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('opens the current numbers', async () => {
    server(running())
    render(<Harness token="token"/>)
    fireEvent.click(await button(/view workout/i))
    expect(await screen.findByRole('dialog', { name: 'Basketball' })).toBeInTheDocument()
    for (const value of ['2,400', '180', '128', '151', '1.52']) expect(await screen.findByText(value)).toBeInTheDocument()
    expect(screen.getByText(/last heart rate 2 minutes ago/)).toBeInTheDocument()
  })

  it('syncs every time it is opened, and says when that failed', async () => {
    const { state } = server(running())
    render(<Harness token="token"/>)
    fireEvent.click(await button(/view workout/i))
    expect(screen.getByText(/syncing/i)).toBeInTheDocument()
    expect(await screen.findByText(/last heart rate/)).toBeInTheDocument()
    expect(state.fetches).toBe(1)
    fireEvent.click(await button('Close'))
    state.statsFail = true
    fireEvent.click(await button(/view workout/i))
    expect(await screen.findByText(/couldn't sync just now/i)).toBeInTheDocument()
    expect(state.fetches).toBe(2)
  })

  it('pauses, resumes, and posts on ending, with a way back', async () => {
    const { calls } = server(running())
    const onChange = vi.fn()
    render(<Harness token="token" onChange={onChange}/>)
    fireEvent.click(await button(/view workout/i))
    fireEvent.click(await button('Pause'))
    expect(await screen.findByText('Paused')).toBeInTheDocument()
    fireEvent.click(await button('Resume'))
    await button('Pause')
    fireEvent.click(await button('End workout'))
    expect(await screen.findByText('Posted to friends')).toBeInTheDocument()
    fireEvent.click(await button('Resume'))
    expect(await screen.findByText('In progress')).toBeInTheDocument()
    fireEvent.click(await button('End workout'))
    fireEvent.click(await button('Done'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /workout/i })).not.toBeInTheDocument()
    expect(calls.map(call => call.path)).toEqual(['1/pause/', '1/resume/', '1/end/', '1/resume/', '1/end/'])
    expect(onChange).toHaveBeenCalledTimes(5)
  }, 10000)

  it('offers a workout that ended by itself until it has been opened', async () => {
    const { state } = server(running())
    const { rerender } = render(<Harness token="token" refreshVersion={0}/>)
    await button(/view workout/i)
    state.workout = running({ ended_at: ago(10), ended_by: 'heart_rate' })
    rerender(<Harness token="token" refreshVersion={1}/>)
    fireEvent.click(await button('Workout ended'))
    expect(await screen.findByText(/ended by itself/i)).toBeInTheDocument()
    fireEvent.click(await button('Done'))
    rerender(<Harness token="token" refreshVersion={2}/>)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Workout ended' })).not.toBeInTheDocument()
  })

  it('reports when a workout is in progress', async () => {
    server(running())
    const onActiveChange = vi.fn()
    render(<Harness token="token" onActiveChange={onActiveChange}/>)
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 })))
    fireEvent.click(await button(/view workout/i))
    fireEvent.click(await button('End workout'))
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(null))
  })

  it('edits only the time that changed', async () => {
    const { calls } = server(running({ ended_at: ago(10), ended_by: 'heart_rate' }))
    render(<Harness token="token"/>)
    fireEvent.click(await button('Workout ended'))
    fireEvent.click(await button('Edit'))
    const value = toField(ago(5))
    fireEvent.change(await screen.findByLabelText('Ended'), { target: { value } })
    fireEvent.click(await button('Save'))
    await waitFor(() => expect(calls).toEqual([{ path: '1/', body: { ended_at: new Date(value).toISOString() } }]))
  })
})

describe('workout times', () => {
  const start = '2026-03-10T18:00:00Z'
  const at = (time: string) => Date.parse(`2026-03-10T${time}Z`)

  it('counts without pauses and stops while paused', () => {
    expect(elapsedLabel(running({ started_at: start }), at('18:04:05'))).toBe('4:05')
    expect(elapsedLabel(running({ started_at: start, paused_seconds: 600 }), at('19:12:09'))).toBe('1:02:09')
    expect(elapsedLabel(running({ started_at: start, paused_at: '2026-03-10T18:10:00Z' }), at('19:00:00'))).toBe('10:00')
    // A device clock slightly behind the server's never shows a negative time.
    expect(elapsedLabel(running({ started_at: start }), at('17:59:58'))).toBe('0:00')
  })

  it('offers to resume only a recently ended workout', () => {
    expect(canResume(running({ ended_at: ago(10) }), Date.now())).toBe(true)
    expect(canResume(running({ ended_at: ago(241) }), Date.now())).toBe(false)
  })
})
