import { useMemo, useState } from 'react'

/** The spinner, message and error shared by syncing and by linking accounts. */
export function useStatus() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  return useMemo(() => ({ busy, message, error, setBusy, setMessage, setError }), [busy, message, error])
}

export type Status = ReturnType<typeof useStatus>
