import { useCallback, useEffect, useRef, useState } from 'react'

import { sendHeartbeat } from '../services/api'

export function useHeartbeat(enabled = true) {
  const [error, setError] = useState('')
  const requestInFlight = useRef(false)

  const send = useCallback(async () => {
    if (document.visibilityState !== 'visible' || requestInFlight.current) return

    requestInFlight.current = true
    try {
      await sendHeartbeat()
      setError('')
    } catch (heartbeatError) {
      setError(
        heartbeatError instanceof Error
          ? heartbeatError.message
          : 'Impossible de signaler votre présence.',
      )
    } finally {
      requestInFlight.current = false
    }
  }, [])

  useEffect(() => {
    if (!enabled) return

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void send()
    }
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void send()
    }, 30_000)
    const initialHeartbeatId = window.setTimeout(() => {
      if (document.visibilityState === 'visible') void send()
    }, 0)

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearInterval(intervalId)
      window.clearTimeout(initialHeartbeatId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [enabled, send])

  return { error }
}
