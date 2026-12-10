import { useEffect, useRef } from 'react'

import type { StudySlot } from '../services/api'

export interface LocalReminder {
  slot: StudySlot
  minutesUntil: number
  occurrenceDate: string
}

function localDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function nextOccurrence(slot: StudySlot, now: Date): Date {
  const currentWeekday = (now.getDay() + 6) % 7
  const daysUntil = (slot.weekday - currentWeekday + 7) % 7
  const start = new Date(now)
  start.setDate(start.getDate() + daysUntil)
  start.setHours(
    Math.floor(slot.start_minute / 60),
    slot.start_minute % 60,
    0,
    0,
  )
  if (start <= now) {
    start.setDate(start.getDate() + 7)
  }
  return start
}

export function useLocalReminders(
  slots: StudySlot[],
  minutesBefore: number,
  onReminder: (reminder: LocalReminder) => void,
) {
  const notifiedOccurrences = useRef(new Set<string>())

  useEffect(() => {
    const checkReminders = () => {
      if (document.visibilityState !== 'visible') return

      const now = new Date()
      for (const slot of slots) {
        const start = nextOccurrence(slot, now)
        const millisecondsUntil = start.getTime() - now.getTime()
        if (millisecondsUntil <= 0 || millisecondsUntil > minutesBefore * 60_000) continue

        const occurrenceDate = localDateKey(start)
        const occurrenceKey = `${slot.id}:${occurrenceDate}`
        if (notifiedOccurrences.current.has(occurrenceKey)) continue

        notifiedOccurrences.current.add(occurrenceKey)
        onReminder({
          slot,
          minutesUntil: Math.ceil(millisecondsUntil / 60_000),
          occurrenceDate,
        })
      }
    }

    const intervalId = window.setInterval(checkReminders, 15_000)
    document.addEventListener('visibilitychange', checkReminders)
    checkReminders()

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', checkReminders)
    }
  }, [minutesBefore, onReminder, slots])
}
