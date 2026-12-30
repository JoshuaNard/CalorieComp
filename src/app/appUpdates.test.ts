import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepAppUpdated } from '@/app/appUpdates'

describe('keepAppUpdated', () => {
  const reload = vi.fn()
  const update = vi.fn(async () => {})
  let stop = () => {}

  function start(controller: object | null = {}) {
    const workers = Object.assign(new EventTarget(), { controller, getRegistration: async () => ({ update }) })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workers })
    stop = keepAppUpdated(reload)
    return () => workers.dispatchEvent(new Event('controllerchange'))
  }

  beforeEach(() => {
    vi.useFakeTimers()
    reload.mockClear()
    update.mockClear()
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
    document.body.innerHTML = ''
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('reloads once when a new version takes over', () => {
    const newVersion = start()
    newVersion()
    vi.advanceTimersByTime(120_000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('does not reload on the first visit, but does for a later version', () => {
    const newVersion = start(null)
    newVersion()
    expect(reload).not.toHaveBeenCalled()
    newVersion()
    expect(reload).toHaveBeenCalledOnce()
  })

  it.each([
    ['a dialog is open', '<div><div role="dialog"></div></div>'],
    ['a form is being filled in', '<form><input value="jordan"></form>'],
  ])('waits while %s', (_, html) => {
    document.body.innerHTML = html
    start()()
    vi.advanceTimersByTime(120_000)
    expect(reload).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    vi.advanceTimersByTime(30_000)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('ignores a closed dialog that is still in the page', () => {
    document.body.innerHTML = '<div style="display: none;"><div role="dialog"></div></div>'
    start()()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('checks for a new version on coming back to the app', async () => {
    start()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(update).toHaveBeenCalledOnce()
  })
})
