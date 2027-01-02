import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// Vitest exposes the jsdom instance separately when Node shadows browser storage.
const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: Window } }

if (window.localStorage !== jsdom.window.localStorage) {
  vi.stubGlobal('localStorage', jsdom.window.localStorage)
}

// jsdom does not implement the layout APIs Ant Design uses for responsive components.
Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (media: string): MediaQueryList => ({
    media,
    matches: false,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  }),
})

vi.stubGlobal('scrollTo', vi.fn())

vi.stubGlobal('ResizeObserver', class implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
})

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
  window.localStorage.clear()
  vi.restoreAllMocks()
})
