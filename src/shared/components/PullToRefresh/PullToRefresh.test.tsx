import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PullToRefresh } from './PullToRefresh'

function drag(distance: number, target: Window | Element = window, dx = 0) {
  fireEvent.touchStart(target, { touches: [{ clientX: 100, clientY: 100 }] })
  fireEvent.touchMove(target, { touches: [{ clientX: 100 + dx, clientY: 100 + distance }] })
  fireEvent.touchEnd(target, { touches: [] })
}

function scrollUp(amount: number, target: Window | Element = window) {
  fireEvent.wheel(target, { deltaY: -amount })
}

describe('PullToRefresh', () => {
  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
  })

  it('syncs after pulling down far enough at the top of the page', () => {
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh}/>)
    drag(60)
    expect(onRefresh).not.toHaveBeenCalled()
    drag(200)
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('ignores pulls that are sideways, below the top, inside a dialog, or while disabled or syncing', () => {
    const onRefresh = vi.fn()
    const { rerender } = render(<><div className="ant-modal-wrap"><p>Dialog</p></div><PullToRefresh onRefresh={onRefresh}/></>)
    drag(200, window, 300)
    drag(200, document.querySelector('.ant-modal-wrap p')!)
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 300 })
    drag(200)
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    rerender(<PullToRefresh onRefresh={onRefresh} disabled/>)
    drag(200)
    rerender(<PullToRefresh onRefresh={onRefresh} refreshing/>)
    drag(200)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('syncs once when a mouse wheel or trackpad keeps scrolling up past the top', () => {
    vi.useFakeTimers()
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh}/>)
    for (let step = 0; step < 20; step++) scrollUp(40)
    expect(onRefresh).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(300) })
    for (let step = 0; step < 20; step++) scrollUp(40)
    expect(onRefresh).toHaveBeenCalledTimes(2)
  })

  it('does not sync from a short scroll or one that pauses partway', () => {
    vi.useFakeTimers()
    const onRefresh = vi.fn()
    render(<PullToRefresh onRefresh={onRefresh}/>)
    scrollUp(100)
    act(() => { vi.advanceTimersByTime(300) })
    scrollUp(100)
    expect(onRefresh).not.toHaveBeenCalled()
  })
})
