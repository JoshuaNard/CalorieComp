import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import WorkoutCheckIn from './WorkoutCheckIn'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('WorkoutCheckIn', () => {
  async function reachReview(recentWorkouts: unknown[] = []) {
    const checkin = { id: 1, username: 'alex', started_at: '2026-12-19T12:00:00Z', date: '2026-12-19', type: 'WORKOUT', posted_at: null }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      if (String(input).endsWith('/check-ins/') && !options?.method) return new Response(JSON.stringify({ pending: [], recent_workouts: recentWorkouts }), { status: 200 })
      return new Response(JSON.stringify(checkin), { status: 200 })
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
    const onPosted = vi.fn()
    render(<WorkoutCheckIn token="token" onPosted={onPosted}/>)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/check-ins/', expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: 'Workout check-in' }))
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
    expect(await screen.findByRole('dialog', { name: 'Review check-in' })).toBeInTheDocument()
    expect(rearStop).toHaveBeenCalledOnce()
    const post = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Post to friends' }))
      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/check-ins/1/', expect.objectContaining({ method: 'POST', body: expect.any(FormData) })))
      const request = fetchMock.mock.calls.find(([path]) => path === '/api/check-ins/1/')?.[1]
      await waitFor(() => expect(onPosted).toHaveBeenCalledOnce())
      return request!
    }
    return { post }
  }

  it('opens the front camera, captures it, switches to the rear camera and posts both photos with workout details', async () => {
    const { post } = await reachReview()
    expect(screen.getByAltText('Captured workout')).toBeInTheDocument()
    expect(screen.getByAltText('Captured selfie')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Attach a synced workout' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration in minutes' }), { target: { value: '40' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: ' Easy run ' } })
    const request = await post()
    const body = request.body as FormData
    expect((body.get('front') as File).name).toBe('front.jpg')
    expect((body.get('rear') as File).name).toBe('rear.jpg')
    expect(body.get('minutes')).toBe('40')
    expect(body.get('calories')).toBeNull()
    expect(body.get('caption')).toBe('Easy run')
    const taken = Date.parse(body.get('captured_at') as string)
    expect(Date.now() - taken).toBeGreaterThanOrEqual(0)
    expect(Date.now() - taken).toBeLessThan(60_000)
    expect((request.headers as Headers).has('Content-Type')).toBe(false)
  })

  it('attaches a recent synced workout and uses its recorded results', async () => {
    const { post } = await reachReview([{ key: 'ride-key', started_at: '2026-12-19T10:00:00Z', type: 'BIKING', minutes: 60, calories: 500, distance: 20 }])
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration in minutes' }), { target: { value: '15' } })
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Attach a synced workout' }))
    fireEvent.click(await screen.findByText(/^Cycling · .* · 60 min · 500 kcal · 20 km$/))
    expect(await screen.findByText('From your synced workout')).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton', { name: 'Duration in minutes' })).not.toBeInTheDocument()
    const body = (await post()).body as FormData
    expect(body.get('workout_key')).toBe('ride-key')
    expect(body.get('exercise_type')).toBe('BIKING')
    expect(body.get('minutes')).toBeNull()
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
      String(input).endsWith('/check-ins/') && !options?.method ? { pending: [] } :
        { id: 1, username: 'alex', type: 'WORKOUT', date: '2026-12-19', started_at: '2026-12-19T12:00:00Z', posted_at: null },
    ), { status: 200 })))
    render(<WorkoutCheckIn token="token"/>)
    fireEvent.click(screen.getByRole('button', { name: 'Workout check-in' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Take selfie' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(stop).toHaveBeenCalledOnce())
  })
})
