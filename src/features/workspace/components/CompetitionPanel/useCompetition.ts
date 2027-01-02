import { useCallback, useEffect, useRef, useState } from 'react'
import { apiRequest, errorMessage } from '@/shared/api/client'
import type { CompetitionView, MetricChoice } from './competitionGoals'
import type { Competition, Preferences } from './preferences'

/** Loads the competition, and again whenever `refreshVersion` changes. */
export function useCompetition(token: string, refreshVersion?: number) {
  const [competition, setCompetition] = useState<Competition | null>(null)
  const [selected, setSelected] = useState<MetricChoice>('overall')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const appliedDefault = useRef(false)

  /** Loads the competition, saving any given preferences first. Resolves to whether it worked. */
  const load = useCallback(async (preferences?: Preferences & { view?: CompetitionView }) => {
    setBusy(true)
    setError('')

    try {
      const options = preferences ? { method: 'PUT', body: JSON.stringify(preferences) } : {}
      const result = await apiRequest<Competition>('/competition/', token, options)
      setCompetition(result)

      // The saved default applies on opening and when it is changed, not over a metric picked since.
      if (!appliedDefault.current || preferences?.view) {
        appliedDefault.current = true
        setSelected(result.view?.metric ?? 'overall')
      }

      return true
    } catch (caught) {
      setError(errorMessage(caught, 'Could not load competition.'))
      return false
    } finally {
      setBusy(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load, refreshVersion])

  return { competition, selected, setSelected, busy, error, load }
}
