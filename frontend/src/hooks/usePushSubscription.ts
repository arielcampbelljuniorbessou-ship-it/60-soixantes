import { useCallback, useEffect, useState } from 'react'

import {
  ApiError,
  fetchVapidPublicKey,
  subscribePushSubscription,
  unsubscribePushSubscription,
  type PushSubscriptionPayload,
} from '../services/api'

function messageFromError(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Une erreur est survenue avec les notifications.'
}

function decodeApplicationServerKey(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4)
  const decoded = window.atob(padded)
  const buffer = new ArrayBuffer(decoded.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index)
  }
  return buffer
}

function supportsPush(): boolean {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window
}

export function usePushSubscription() {
  const supported = supportsPush()
  const [permission, setPermission] = useState<NotificationPermission>(
    supported ? Notification.permission : 'default',
  )
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supported) return

    let active = true
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        if (active) setSubscribed(subscription !== null)
      })
      .catch((loadError: unknown) => {
        if (active) setError(messageFromError(loadError))
      })

    return () => {
      active = false
    }
  }, [supported])

  const subscribe = useCallback(async () => {
    if (!supported) {
      const unsupportedError = new Error('Les notifications push ne sont pas prises en charge par ce navigateur.')
      setError(unsupportedError.message)
      throw unsupportedError
    }

    setBusy(true)
    setError('')
    try {
      const nextPermission = await Notification.requestPermission()
      setPermission(nextPermission)
      if (nextPermission !== 'granted') {
        throw new Error(
          nextPermission === 'denied'
            ? 'Autorisez les notifications dans les réglages de votre navigateur.'
            : 'Autorisez les notifications pour activer les rappels.',
        )
      }

      const registration = await navigator.serviceWorker.ready
      const existingSubscription = await registration.pushManager.getSubscription()
      const subscription = existingSubscription ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(await fetchVapidPublicKey()),
      })
      const serialized = subscription.toJSON()
      const payload: PushSubscriptionPayload = {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: serialized.keys?.p256dh ?? '',
          auth: serialized.keys?.auth ?? '',
        },
      }
      if (!payload.keys.p256dh || !payload.keys.auth) {
        throw new Error('Le navigateur n’a pas fourni les clés de souscription push.')
      }

      await subscribePushSubscription(payload)
      setSubscribed(true)
      return subscription
    } catch (subscribeError) {
      setError(messageFromError(subscribeError))
      throw subscribeError
    } finally {
      setBusy(false)
    }
  }, [supported])

  const unsubscribe = useCallback(async () => {
    if (!supported) return

    setBusy(true)
    setError('')
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        setSubscribed(false)
        return
      }

      try {
        await unsubscribePushSubscription(subscription.endpoint)
      } catch (unsubscribeError) {
        if (!(unsubscribeError instanceof ApiError && unsubscribeError.status === 404)) {
          throw unsubscribeError
        }
      }

      const removed = await subscription.unsubscribe()
      if (!removed) {
        throw new Error('Le navigateur n’a pas pu désactiver les notifications sur cet appareil.')
      }
      setSubscribed(false)
    } catch (unsubscribeError) {
      setError(messageFromError(unsubscribeError))
      throw unsubscribeError
    } finally {
      setBusy(false)
    }
  }, [supported])

  return { supported, permission, subscribed, busy, error, subscribe, unsubscribe }
}
