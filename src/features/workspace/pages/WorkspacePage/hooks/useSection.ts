import { useCallback, useState } from 'react'

export type Section = 'overview' | 'competition' | 'friends' | 'profile'

/** Workout reminder links open the competition tab. */
const firstSection = (): Section => new URLSearchParams(window.location.search).has('checkin') ? 'competition' : 'overview'

/** The tab being shown. Opening one, even the current one, starts at the top. */
export function useSection() {
  const [section, setSection] = useState(firstSection)

  const openSection = useCallback((next: Section) => {
    setSection(next)
    window.scrollTo(0, 0)
  }, [])

  return { section, openSection }
}
