import { Avatar, Button, Skeleton } from 'antd'
import { ChevronLeft, ChevronRight, Clock, Images, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { apiRequest } from '@/shared/api/client'
import StatusMessage from '@/shared/components/StatusMessage/StatusMessage'
import CheckInPhotos from '@/features/workspace/components/WorkoutCheckIn/CheckInPhotos'
import type { CheckIn } from '@/features/workspace/components/WorkoutCheckIn/types'
import { checkinTime, timeAgo, workoutIcon, workoutName, workoutTimeLabel } from '@/features/workspace/components/WorkoutCheckIn/workoutDisplay'
import './WorkoutFeed.css'

type Props = {
  token: string
  username?: string
  /** Limit posts to these usernames; undefined shows every friend. */
  only?: string[]
  refreshVersion?: number
  title?: string
  description?: string
}

const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

function FeedSlide({ checkin, token, own, loadPhotos, position, total }: {
  checkin: CheckIn; token: string; own: boolean; loadPhotos: boolean; position: number; total: number
}) {
  const Icon = workoutIcon(checkin.type)
  const taken = checkinTime(checkin)
  const results = checkin.results

  const readings = results ? [
    { label: 'Duration', value: results.minutes, unit: 'min' },
    { label: 'Energy', value: results.calories, unit: 'kcal' },
    { label: 'Distance', value: results.distance, unit: 'km' },
  ].filter(item => item.value != null) : []

  return (
    <article
      className="workout-feed-slide"
      aria-roledescription="slide"
      aria-label={`${position} of ${total}: ${own ? 'Your' : `${checkin.username}'s`} ${workoutName(checkin.type).toLowerCase()}`}
    >
      <div className="workout-feed-media">
        {loadPhotos ? <CheckInPhotos token={token} checkin={checkin}/> : <div className="workout-feed-placeholder"/>}

        <div className="workout-feed-author">
          <Avatar size={26}>{checkin.username.slice(0, 1).toUpperCase()}</Avatar>
          <strong>{own ? 'You' : checkin.username}</strong>
          <time dateTime={taken}>{timeAgo(taken)}</time>
        </div>
      </div>

      <div className="workout-feed-info">
        <div className="workout-feed-type">
          <span className="workout-feed-icon"><Icon size={18} aria-hidden="true"/></span>
          <h3>{workoutName(checkin.type)}</h3>

          {checkin.results_source && (
            <span className={`workout-feed-source workout-feed-source-${checkin.results_source}`}>
              {checkin.results_source === 'synced' ? 'Synced' : 'Logged'}
            </span>
          )}
        </div>

        <p className="workout-feed-time">
          <Clock size={14} aria-hidden="true"/>
          <time dateTime={taken}>{workoutTimeLabel(taken)}</time>
        </p>

        {readings.length > 0 ? (
          <dl className="workout-feed-readings">
            {readings.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{decimal.format(item.value!)} <small>{item.unit}</small></dd></div>)}
          </dl>
        ) : <p className="workout-feed-pending">{checkin.results_shared === false ? 'Workout results are private.' : 'Results appear after the workout syncs.'}</p>}

        {checkin.caption && <p className="workout-feed-caption">{checkin.caption}</p>}
      </div>
    </article>
  )
}

function WorkoutFeed({ token, username, only, refreshVersion, title = 'Workout feed', description }: Props) {
  const [posts, setPosts] = useState<CheckIn[] | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [index, setIndex] = useState(0)
  const [reach, setReach] = useState(3)
  const track = useRef<HTMLDivElement>(null)

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setError('')

    try {
      const result = await apiRequest<{ check_ins?: CheckIn[] }>('/friends/activity/', token, signal ? { signal } : {})
      if (!signal?.aborted) setPosts(result.check_ins ?? [])
    } catch (caught) {
      if (!signal?.aborted) setError(caught instanceof Error ? caught.message : 'Could not load workout posts.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [token])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, refreshVersion])

  const visible = (posts ?? []).filter(post => !only || only.includes(post.username))
  const onlyKey = only?.join(',')
  useEffect(() => {
    setIndex(0)
    track.current?.scrollTo?.({ left: 0 })
  }, [onlyKey, posts])
  useEffect(() => { setReach(current => Math.max(current, index + 3)) }, [index])

  function go(next: number) {
    const target = Math.max(0, Math.min(visible.length - 1, next))
    setIndex(target)
    const slide = track.current?.children[target] as HTMLElement | undefined
    // Slides are positioned relative to the track, so offsetLeft is the scroll position.
    if (slide && track.current) track.current.scrollTo?.({ left: slide.offsetLeft, behavior: 'smooth' })
  }

  function onScroll() {
    const element = track.current
    if (!element) return
    const slides = Array.from(element.children) as HTMLElement[]
    const left = element.scrollLeft

    const nearest = slides.reduce((best, slide, i) =>
      Math.abs(slide.offsetLeft - left) < Math.abs(slides[best].offsetLeft - left) ? i : best, 0)

    if (nearest !== index) setIndex(nearest)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1) }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1) }
  }

  return (
    <section
      className="workout-feed"
      aria-roledescription="carousel"
      aria-label={title}
    >
      <div className="workout-feed-heading">
        <div><h2>{title}</h2><p>{description ?? `${only ? 'Check-ins from your competition' : 'Check-ins from you and your friends'} · last 30 days`}</p></div>

        <div className="workout-feed-controls">
          {visible.length > 0 && <span className="workout-feed-count" aria-live="polite">{index + 1} / {visible.length}</span>}

          <Button
            shape="circle"
            icon={<ChevronLeft size={17}/>}
            aria-label="Previous post"
            disabled={index === 0}
            onClick={() => go(index - 1)}/>

          <Button
            shape="circle"
            icon={<ChevronRight size={17}/>}
            aria-label="Next post"
            disabled={index >= visible.length - 1}
            onClick={() => go(index + 1)}/>

          <Button
            shape="circle"
            type="text"
            icon={<RefreshCw size={16}/>}
            aria-label="Refresh workout feed"
            disabled={loading}
            onClick={() => load()}/>
        </div>
      </div>

      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      {posts === null && loading ? <Skeleton.Node active className="workout-feed-skeleton"><Images size={28}/></Skeleton.Node> :
        visible.length === 0 ? (
          <div className="workout-feed-empty">
            <Images size={26} aria-hidden="true"/>
            <p>{only?.length === 1 && only[0] !== username ? 'No workout photos from this friend yet.' : 'No workout photos yet. Post a workout check-in to start the feed.'}</p>
          </div>
        ) : (
          <>
            <div
              ref={track}
              className="workout-feed-track"
              tabIndex={0}
              onScroll={onScroll}
              onKeyDown={onKeyDown}
              aria-label="Swipe or use arrow keys to browse workout posts"
            >
              {visible.map((post, i) => (
                <FeedSlide
                  key={post.id}
                  checkin={post}
                  token={token}
                  own={post.username === username}
                  loadPhotos={i < reach}
                  position={i + 1}
                  total={visible.length}/>
              ))}
            </div>

            {visible.length > 1 && visible.length <= 12 && (
              <div
                className="workout-feed-dots"
                role="group"
                aria-label="Choose post"
              >
                {visible.map((post, i) => (
                  <button
                    key={post.id}
                    type="button"
                    aria-label={`Show post ${i + 1}`}
                    aria-current={i === index}
                    onClick={() => go(i)}/>
                ))}
              </div>
            )}
          </>
        )}
    </section>
  )
}

export default WorkoutFeed
