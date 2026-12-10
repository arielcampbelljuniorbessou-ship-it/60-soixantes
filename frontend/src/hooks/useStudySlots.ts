import { useCallback, useEffect, useState } from 'react'

import {
  createStudySlot,
  deleteStudySlot,
  fetchStudySlots,
  updateStudySlot,
  type StudySlot,
  type StudySlotInput,
} from '../services/api'

function messageFromError(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Impossible de charger le programme d’étude.'
}

function sortSlots(slots: StudySlot[]): StudySlot[] {
  return [...slots].sort((a, b) =>
    a.weekday - b.weekday || a.start_minute - b.start_minute || a.id - b.id,
  )
}

export function useStudySlots() {
  const [slots, setSlots] = useState<StudySlot[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setSlots(sortSlots(await fetchStudySlots()))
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

  const create = useCallback(async (input: StudySlotInput) => {
    setSaving(true)
    setError('')
    try {
      const created = await createStudySlot(input)
      setSlots((current) => sortSlots([...current, created]))
      return created
    } catch (saveError) {
      setError(messageFromError(saveError))
      throw saveError
    } finally {
      setSaving(false)
    }
  }, [])

  const update = useCallback(async (id: number, input: Partial<StudySlotInput>) => {
    setSaving(true)
    setError('')
    try {
      const updated = await updateStudySlot(id, input)
      setSlots((current) => sortSlots(
        current.map((slot) => slot.id === updated.id ? updated : slot),
      ))
      return updated
    } catch (saveError) {
      setError(messageFromError(saveError))
      throw saveError
    } finally {
      setSaving(false)
    }
  }, [])

  const remove = useCallback(async (id: number) => {
    setSaving(true)
    setError('')
    try {
      await deleteStudySlot(id)
      setSlots((current) => current.filter((slot) => slot.id !== id))
    } catch (saveError) {
      setError(messageFromError(saveError))
      throw saveError
    } finally {
      setSaving(false)
    }
  }, [])

  return { slots, loading, saving, error, reload, create, update, remove }
}
