import { useCallback, useEffect, useState } from 'react'

import {
  fetchReminderSettings,
  updateReminderSettings,
  type ReminderSettings,
} from '../services/api'

const defaultSettings: ReminderSettings = {
  enabled: false,
  minutes_before: 10,
  timezone: 'Africa/Abidjan',
}

function messageFromError(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Impossible de charger les paramètres de rappel.'
}

export function useReminderSettings() {
  const [settings, setSettings] = useState<ReminderSettings>(defaultSettings)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setSettings(await fetchReminderSettings())
      setError('')
    } catch (loadError) {
      setError(messageFromError(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void reload()
    }, 0)
    return () => window.clearTimeout(timerId)
  }, [reload])

  const save = useCallback(async (nextSettings: ReminderSettings) => {
    setSaving(true)
    setError('')
    try {
      const saved = await updateReminderSettings(nextSettings)
      setSettings(saved)
      return saved
    } catch (saveError) {
      setError(messageFromError(saveError))
      throw saveError
    } finally {
      setSaving(false)
    }
  }, [])

  return { settings, loading, saving, error, reload, save }
}
