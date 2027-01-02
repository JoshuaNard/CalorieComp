import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './PullToRefresh.css'

/** How far the indicator must travel, in pixels, before letting go starts a refresh. */
export const PULL_THRESHOLD = 72
const MAX_PULL = 110
/** Dragging moves the indicator at half speed, so the pull feels weighted. */
const TOUCH_RESISTANCE = 0.5
const WHEEL_RESISTANCE = 0.4
/** A wheel or trackpad gesture counts as over once it has been still this long. */
const WHEEL_IDLE_MS = 250
/** Pulls that start in these don't refresh the page: dialogs, menus and sideways carousels scroll on their own. */
const IGNORED = '.ant-modal-wrap, .ant-drawer, .ant-select-dropdown, .ant-picker-dropdown, [data-no-pull-refresh]'

type Props = {
  onRefresh: () => Promise<void> | void
  refreshing?: boolean
  disabled?: boolean
}

function ignored(target: EventTarget | null) {
  return target instanceof Element && target.closest(IGNORED) !== null
}

function atTop() {
  return window.scrollY <= 0
}

/**
 * Scrolling past the top of the page refreshes it: pull down and let go on a touch screen,
 * or keep scrolling up with a mouse wheel or trackpad.
 */
function PullToRefresh({ onRefresh, refreshing = false, disabled = false }: Props) {
  const [pull, setPull] = useState(0)
  const [input, setInput] = useState<'touch' | 'wheel'>('touch')
  const latest = useRef({ onRefresh, blocked: disabled || refreshing })
  latest.current = { onRefresh, blocked: disabled || refreshing }

  useEffect(() => {
    let touchStart: { x: number; y: number } | null = null
    let touchPull = 0
    let wheelTotal = 0
    let wheelDone = false
    let wheelTimer: ReturnType<typeof setTimeout> | undefined

    function refresh() {
      if (!latest.current.blocked) void latest.current.onRefresh()
    }

    function onTouchStart(event: TouchEvent) {
      touchStart = null
      touchPull = 0
      if (event.touches.length !== 1 || !atTop() || ignored(event.target) || latest.current.blocked) return
      touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY }
      setInput('touch')
    }

    function onTouchMove(event: TouchEvent) {
      if (!touchStart) return
      const dx = event.touches[0].clientX - touchStart.x
      const dy = event.touches[0].clientY - touchStart.y

      if (!atTop() || dy <= 0 || Math.abs(dx) > dy) {
        touchStart = null
        touchPull = 0
        setPull(0)
        return
      }

      touchPull = Math.min(MAX_PULL, dy * TOUCH_RESISTANCE)
      setPull(touchPull)
    }

    function onTouchEnd() {
      if (touchStart && touchPull >= PULL_THRESHOLD) refresh()
      touchStart = null
      touchPull = 0
      setPull(0)
    }

    function onWheel(event: WheelEvent) {
      if (event.deltaY >= 0 || !atTop() || ignored(event.target) || latest.current.blocked) return
      clearTimeout(wheelTimer)
      // Wait for the gesture to finish, so trackpad momentum can't start a second refresh.
      wheelTimer = setTimeout(() => {
        wheelTotal = 0
        wheelDone = false
        setPull(0)
      }, WHEEL_IDLE_MS)
      if (wheelDone) return
      setInput('wheel')
      wheelTotal += -event.deltaY
      const distance = Math.min(MAX_PULL, wheelTotal * WHEEL_RESISTANCE)
      setPull(distance)

      if (distance >= PULL_THRESHOLD) {
        wheelDone = true
        setPull(0)
        refresh()
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd)
    window.addEventListener('touchcancel', onTouchEnd)
    window.addEventListener('wheel', onWheel, { passive: true })

    return () => {
      clearTimeout(wheelTimer)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
      window.removeEventListener('wheel', onWheel)
    }
  }, [])

  const ready = pull >= PULL_THRESHOLD
  const visible = refreshing || pull > 0
  const label = refreshing ? 'Syncing…' : ready ? 'Release to sync' : input === 'wheel' ? 'Keep scrolling to sync' : 'Pull to sync'
  const offset = refreshing ? PULL_THRESHOLD * 0.6 : pull * 0.6

  return (
    <>
      <div
        className={`pull-refresh${visible ? ' pull-refresh-visible' : ''}${refreshing ? ' pull-refresh-active' : ''}`}
        style={{ transform: `translate(-50%, ${offset}px)` }}
        aria-hidden="true"
      >
        <RefreshCw size={16} style={refreshing ? undefined : { transform: `rotate(${(pull / PULL_THRESHOLD) * 270}deg)` }}/>
        <span>{label}</span>
      </div>

      <span className="visually-hidden" role="status">{refreshing ? 'Syncing' : ''}</span>
    </>
  )
}

export default PullToRefresh
