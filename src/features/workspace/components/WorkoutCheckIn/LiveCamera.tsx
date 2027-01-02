import { Button, Spin } from 'antd'
import { Camera, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

type CameraSide = 'front' | 'rear'
type Props = {
  side: CameraSide
  frontPreview?: string
  onCapture: (side: CameraSide, file: File) => void
}

function cameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is required. Allow camera access for CalorieComp and try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'This camera is unavailable. Open CalorieComp on a phone with front and rear cameras.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera is busy. Close other camera apps and try again.'
  return error instanceof Error ? error.message : 'Could not open the camera. Try again.'
}

function LiveCamera({ side, frontPreview, onCapture }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [ready, setReady] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const active = useRef(false)

  useEffect(() => {
    let cancelled = false
    active.current = true
    setReady(false)
    setError('')
    setCapturing(false)

    async function openCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Live camera access requires HTTPS and a supported browser.')
        return
      }

      try {
        const next = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            // A computer's webcam has no direction, so local development accepts any camera.
            facingMode: { [import.meta.env.MODE === 'development' ? 'ideal' : 'exact']: side === 'front' ? 'user' : 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })

        if (cancelled) {
          next.getTracks().forEach(track => track.stop())
          return
        }

        stream.current = next

        if (!video.current) {
          next.getTracks().forEach(track => track.stop())
          return
        }

        video.current.srcObject = next
        await video.current.play()
        if (!cancelled) setReady(Boolean(video.current?.videoWidth && video.current?.videoHeight))
      } catch (caught) {
        if (!cancelled) {
          stream.current?.getTracks().forEach(track => track.stop())
          stream.current = null
          setReady(false)
          setError(cameraError(caught))
        }
      }
    }

    // Let a cancelled render release its resources before requesting hardware.
    queueMicrotask(() => { if (!cancelled) void openCamera() })

    return () => {
      cancelled = true
      active.current = false
      stream.current?.getTracks().forEach(track => track.stop())
      stream.current = null
      if (video.current) video.current.srcObject = null
    }
  }, [side, attempt])

  async function takePhoto() {
    const element = video.current
    if (!element || !ready || capturing || !element.videoWidth || !element.videoHeight) return
    setCapturing(true)
    setError('')

    try {
      const scale = Math.min(1, 1280 / Math.max(element.videoWidth, element.videoHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(element.videoWidth * scale)
      canvas.height = Math.round(element.videoHeight * scale)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not capture the camera image.')
      context.drawImage(element, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88))
      if (!active.current) return
      if (!blob) throw new Error('Could not capture the photo. Try again.')
      // Release the current camera before the next camera request on iOS.
      stream.current?.getTracks().forEach(track => track.stop())
      stream.current = null
      element.srcObject = null
      onCapture(side, new File([blob], `${side}.jpg`, { type: 'image/jpeg' }))
    } catch (caught) {
      if (active.current) setError(cameraError(caught))
    } finally {
      if (active.current) setCapturing(false)
    }
  }

  return (
    <section className="live-checkin-camera" aria-label={side === 'front' ? 'Front camera' : 'Rear camera'}>
      <div className="live-camera-viewfinder">
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          className={side === 'front' ? 'live-camera-mirror' : ''}
          onCanPlay={() => {
            if (stream.current && video.current?.videoWidth) setReady(true)
          }}
          aria-label={side === 'front' ? 'Live front camera' : 'Live rear camera'}/>

        <div className="live-camera-step">{side === 'front' ? '1 / 2 · Selfie' : '2 / 2 · Your workout'}</div>

        {frontPreview && side === 'rear' && (
          <img
            className="live-camera-inset"
            src={frontPreview}
            alt="Captured selfie"/>
        )}

        {!ready && (
          <div className="live-camera-state">
            {error ? <><Camera size={30}/><p role="alert">{error}</p><Button icon={<RotateCcw size={16}/>} onClick={() => setAttempt(value => value + 1)}>Try camera again</Button></>
              : <><Spin/><span>{side === 'front' ? 'Opening front camera…' : 'Switching to rear camera…'}</span></>}
          </div>
        )}
      </div>

      <div className="live-camera-controls">
        <button
          className="live-camera-shutter"
          type="button"
          disabled={!ready || capturing}
          aria-label={side === 'front' ? 'Take selfie' : 'Take workout photo'}
          onClick={takePhoto}
        >
          <span/>
        </button>

        <p>{error && ready ? error : side === 'front' ? 'Take a selfie to switch to the rear camera.' : 'Capture what you’re doing.'}</p>
      </div>
    </section>
  )
}

export default LiveCamera
