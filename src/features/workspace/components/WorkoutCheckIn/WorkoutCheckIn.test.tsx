import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkoutCheckIn } from './WorkoutCheckIn'

afterEach(() => {
  vi.restoreAllMocks()
})

/** Stands in for the page, which has the button that begins a workout. */
function Harness({ onChange }: { onChange?: () => void }) {
  const [starting, setStarting] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setStarting(true)}>Start</button>

      <WorkoutCheckIn
        token="token"
        prompt
        starting={starting}
        onStartingChange={setStarting}
        onChange={onChange}/>
    </>
  )
}

describe('WorkoutCheckIn', () => {
  /** Takes both photos, to begin a workout or for one the watch recorded. */
  async function takePhotos({ pending = [] as unknown[], recent = [] as unknown[] } = {}) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      if (String(input).endsWith('/check-ins/') && !options?.method) return new Response(JSON.stringify({ workout_in_progress: false, pending, recent_workouts: recent }), { status: 200 })
      return new Response(JSON.stringify({ id: 1 }), { status: 200 })
    })

    const frontStop = vi.fn()
    const rearStop = vi.fn()

    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      const facing = (constraints.video as MediaTrackConstraints).facingMode as ConstrainDOMStringParameters
      if (facing.exact === 'environment') expect(frontStop).toHaveBeenCalledOnce()
      return { getTracks: () => [{ stop: facing.exact === 'user' ? frontStop : rearStop }] } as unknown as MediaStream
    })

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(720)
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1280)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['photo'], { type: 'image/jpeg' })))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:photo'), revokeObjectURL: vi.fn() }))
    const onChange = vi.fn()
    render(<Harness onChange={onChange}/>)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/check-ins/', expect.anything()))
    if (!pending.length) fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByRole('dialog', { name: 'Workout camera' })).toBeInTheDocument()
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
      audio: false, video: expect.objectContaining({ facingMode: { exact: 'user' } }),
    }))
    const selfie = screen.getByRole('button', { name: 'Take selfie' })
    await waitFor(() => expect(selfie).toBeEnabled())
    fireEvent.click(selfie)
    const workout = await screen.findByRole('button', { name: 'Take workout photo' })
    await waitFor(() => expect(workout).toBeEnabled())
    expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({
      video: expect.objectContaining({ facingMode: { exact: 'environment' } }),
    }))
    fireEvent.click(workout)
    expect(await screen.findByRole('dialog', { name: pending.length ? 'Review check-in' : 'Choose your workout' })).toBeInTheDocument()
    expect(rearStop).toHaveBeenCalledOnce()
    const dialog = within(screen.getByRole('dialog'))

    const submit = async (button: string, path: string) => {
      fireEvent.click(dialog.getByRole('button', { name: button }))
      await waitFor(() => expect(onChange).toHaveBeenCalledOnce())
      const request = fetchMock.mock.calls.find(([input, options]) => input === path && options?.method === 'POST')?.[1]
      return request!
    }

    return { submit, dialog }
  }

  async function choose(field: string, option: string | RegExp) {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: field }))
    fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }))
  }

  it('takes both photos, then offers to begin once a workout is chosen', async () => {
    const { submit, dialog } = await takePhotos()
    expect(screen.getByAltText('Captured workout')).toBeInTheDocument()
    expect(screen.getByAltText('Captured selfie')).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Begin workout' })).not.toBeInTheDocument()
    await choose('Workout type', 'Walking')
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: ' Lunch lap ' } })
    const request = await submit('Begin workout', '/api/workouts/')
    const body = request.body as FormData
    expect((body.get('front') as File).name).toBe('front.jpg')
    expect((body.get('rear') as File).name).toBe('rear.jpg')
    expect(body.get('type')).toBe('WALKING')
    expect(body.get('caption')).toBe('Lunch lap')
    expect(Date.now() - Date.parse(body.get('captured_at') as string)).toBeLessThan(60_000)
    expect((request.headers as Headers).has('Content-Type')).toBe(false)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('posts photos for a workout the watch recorded', async () => {
    const checkin = { id: 1, username: 'alex', type: 'WORKOUT', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z', posted_at: null }

    const { submit } = await takePhotos({
      pending: [checkin], recent: [{ key: 'ride-key', started_at: '2026-12-19T10:00:00Z', type: 'BIKING', minutes: 60, calories: 500, distance: 20 }],
    })

    await choose('Workout', /^Cycling · .* · 60 min · 500 kcal · 20 km$/)
    const body = (await submit('Post to friends', '/api/check-ins/1/')).body as FormData
    expect(body.get('workout_key')).toBe('ride-key')
    expect(body.get('exercise_type')).toBe('BIKING')
  })

  it('stops the live camera when the check-in is closed', async () => {
    const stop = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(720)
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1280)
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => new Response(JSON.stringify(
      String(input).endsWith('/check-ins/') && !options?.method ? { pending: [{ id: 1, username: 'alex', type: 'WORKOUT', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z', posted_at: null }] } :
        { id: 1, username: 'alex', type: 'WORKOUT', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z', posted_at: null },
    ), { status: 200 })))
    render(<Harness/>)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Take selfie' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(stop).toHaveBeenCalledOnce())
  })

  it('only reminds about a check-in, without opening it, when not prompting', async () => {
    const checkin = { id: 1, username: 'alex', type: 'WORKOUT', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z', posted_at: null }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ pending: [checkin] }))))

    render(
      <WorkoutCheckIn
        token="token"
        starting={false}
        onStartingChange={vi.fn()}/>,
    )

    const finish = await screen.findByRole('button', { name: 'Finish check-in' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(finish)
    expect(await screen.findByRole('dialog', { name: 'Workout camera' })).toBeInTheDocument()
  })
})
