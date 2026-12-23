import { describe, expect, it } from 'vitest'
import { checkinTime, timeAgo, workoutTimeLabel } from './workoutDisplay'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute)
const clock = (date: Date) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)

describe('workout times', () => {
  const now = at(23, 9)

  it('labels the day and clock time of a workout', () => {
    expect(workoutTimeLabel(at(23, 6, 42).toISOString(), now)).toBe(`Today · ${clock(at(23, 6, 42))}`)
    expect(workoutTimeLabel(at(22, 18, 5).toISOString(), now)).toBe(`Yesterday · ${clock(at(22, 18, 5))}`)
    expect(workoutTimeLabel(at(20, 7).toISOString(), now)).toMatch(/Dec 20 · /)
  })

  it('says how long ago a post was', () => {
    expect(timeAgo(at(23, 8, 59, ).toISOString(), now.getTime() + 20_000)).toMatch(/minute/)
    expect(timeAgo(at(23, 9).toISOString(), now.getTime() + 10_000)).toBe('just now')
    expect(timeAgo(at(23, 6).toISOString(), now.getTime())).toMatch(/3 hours ago/)
  })

  it('prefers when the photo was taken over when it was posted', () => {
    const base = { started_at: '2026-12-23T05:00:00Z', posted_at: '2026-12-23T07:00:00Z' }
    expect(checkinTime({ ...base, captured_at: '2026-12-23T06:00:00Z' })).toBe('2026-12-23T06:00:00Z')
    expect(checkinTime({ ...base, captured_at: null })).toBe('2026-12-23T07:00:00Z')
  })
})
