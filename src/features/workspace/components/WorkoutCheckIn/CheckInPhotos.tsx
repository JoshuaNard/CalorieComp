import { useEffect, useState } from 'react'
import { Spin } from 'antd'
import type { CheckIn } from './types'
import './WorkoutCheckIn.css'

function CheckInPhotos({ token, checkin }: { token: string; checkin: CheckIn }) {
  const [photos, setPhotos] = useState<{ front: string; rear: string } | null>(null)
  const [error, setError] = useState(false)
  const [showSelfie, setShowSelfie] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const urls: string[] = []

    async function photo(side: 'front' | 'rear') {
      const response = await fetch(`/api/check-ins/${checkin.id}/photo/${side}/`, {
        signal: controller.signal, headers: { Authorization: `Token ${token}` },
      })

      if (!response.ok) throw new Error('Photo unavailable')
      const blob = await response.blob()
      if (controller.signal.aborted) return ''
      const url = URL.createObjectURL(blob)
      urls.push(url)
      return url
    }

    Promise.all([photo('front'), photo('rear')]).then(([front, rear]) => {
      if (!controller.signal.aborted) setPhotos({ front, rear })
    }).catch(() => { if (!controller.signal.aborted) setError(true) })

    return () => {
      controller.abort()
      urls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [token, checkin.id])

  if (error) return <p className="social-empty">These photos are no longer available.</p>
  if (!photos) return <div className="checkin-photo-loading"><Spin size="small"/></div>
  return (
    <div className="checkin-photo-pair">
      <img
        className="checkin-primary-photo"
        src={showSelfie ? photos.front : photos.rear}
        alt={showSelfie ? `${checkin.username}'s selfie` : `${checkin.username}'s workout`}
        loading="lazy"/>

      <button
        type="button"
        className="checkin-photo-swap"
        onClick={() => setShowSelfie(value => !value)}
        aria-label={showSelfie ? 'Show workout photo full size' : 'Show selfie full size'}
      >
        <img
          src={showSelfie ? photos.rear : photos.front}
          alt={showSelfie ? 'Workout photo' : 'Selfie'}
          loading="lazy"/>
      </button>
    </div>
  )
}

export default CheckInPhotos
