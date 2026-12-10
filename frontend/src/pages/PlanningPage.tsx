import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent } from 'react'
import { ArrowLeft, CalendarDays, Clock3, LogOut, Plus, Trash2, X } from 'lucide-react'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import { useLocalReminders, type LocalReminder } from '../hooks/useLocalReminders'
import { useReminderSettings } from '../hooks/useReminderSettings'
import { useStudySlots } from '../hooks/useStudySlots'
import type { usePushSubscription } from '../hooks/usePushSubscription'
import {
  ApiError,
  fetchStudySubjects,
  type StudySlot,
  type StudySlotInput,
  type StudySubject,
  type Student,
  type ReminderSettings,
} from '../services/api'

interface PlanningPageProps {
  student: Student
  loggingOut: boolean
  logoutError: string
  heartbeatError: string
  pushSubscription: ReturnType<typeof usePushSubscription>
  onNavigateBack: () => void
  onLogout: () => void
}

type SlotDraft = StudySlotInput
type SlotStyle = CSSProperties & { '--slot-accent': string }

const weekdays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const hours = Array.from({ length: 24 }, (_, hour) => hour)
const subjectColors = ['#3675b5', '#21846a', '#a05091', '#a56622', '#5869b3', '#b34c55', '#378391', '#77703b']
const reminderIntervals: ReminderSettings['minutes_before'][] = [5, 10, 15, 30, 60]
const hourHeight = 60

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message
  return 'Une erreur inattendue est survenue. Réessayez.'
}

function formatMinutes(minutes: number): string {
  const hour = Math.floor(minutes / 60)
  const minute = minutes % 60
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function formatDuration(minutes: number): string {
  const wholeHours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (wholeHours === 0) return `${remainingMinutes} min`
  return remainingMinutes === 0 ? `${wholeHours} h` : `${wholeHours} h ${remainingMinutes} min`
}

function defaultDuration(startMinute: number): number {
  return Math.min(60, 1440 - startMinute)
}

function getSubjectColor(subjects: StudySubject[], subjectId: string): string {
  const index = subjects.findIndex((subject) => subject.id === subjectId)
  return subjectColors[(index < 0 ? 0 : index) % subjectColors.length]
}

function isAppleMobileDevice(): boolean {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function PlanningPage({
  student,
  loggingOut,
  logoutError,
  heartbeatError,
  pushSubscription,
  onNavigateBack,
  onLogout,
}: PlanningPageProps) {
  const { slots, loading, saving, error, reload, create, update, remove } = useStudySlots()
  const {
    settings,
    loading: settingsLoading,
    saving: settingsSaving,
    error: settingsError,
    reload: reloadSettings,
    save: saveSettings,
  } = useReminderSettings()
  const [subjects, setSubjects] = useState<StudySubject[]>([])
  const [subjectsLoading, setSubjectsLoading] = useState(true)
  const [subjectsError, setSubjectsError] = useState('')
  const [subjectsRetry, setSubjectsRetry] = useState(0)
  const [selectedDay, setSelectedDay] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSlot, setEditingSlot] = useState<StudySlot | null>(null)
  const [draft, setDraft] = useState<SlotDraft>({
    matiere: '',
    weekday: 0,
    start_minute: 360,
    duration_minutes: 60,
  })
  const [formError, setFormError] = useState('')
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const toastTimer = useRef<number | null>(null)
  const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const appleMobileDevice = isAppleMobileDevice()

  useEffect(() => {
    let active = true
    async function loadSubjects() {
      try {
        const availableSubjects = await fetchStudySubjects()
        if (active) {
          setSubjects(availableSubjects)
          setDraft((current) => ({
            ...current,
            matiere: current.matiere || availableSubjects[0]?.id || '',
          }))
        }
      } catch (loadError) {
        if (active) setSubjectsError(getErrorMessage(loadError))
      } finally {
        if (active) setSubjectsLoading(false)
      }
    }

    void loadSubjects()
    return () => {
      active = false
    }
  }, [subjectsRetry])

  useEffect(() => {
    if (gridRef.current) gridRef.current.scrollTop = 6 * hourHeight
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    }
  }, [])

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    setToast({ message, error: isError })
    toastTimer.current = window.setTimeout(() => setToast(null), 4200)
  }, [])

  const handleLocalReminder = useCallback((reminder: LocalReminder) => {
    const subject = subjects.find((item) => item.id === reminder.slot.matiere)?.name ?? 'Votre séance'
    const end = formatMinutes(reminder.slot.start_minute + reminder.slot.duration_minutes)
    showToast(`Rappel : ${subject} commence dans ${reminder.minutesUntil} min (${formatMinutes(reminder.slot.start_minute)}–${end}).`)
  }, [showToast, subjects])

  useLocalReminders(
    settings.enabled ? slots : [],
    settings.minutes_before,
    handleLocalReminder,
  )

  async function saveReminderChanges(changes: Partial<ReminderSettings>) {
    try {
      await saveSettings({ ...settings, ...changes, timezone: browserTimezone })
      showToast('Les paramètres de rappel ont été enregistrés.')
    } catch (saveError) {
      showToast(getErrorMessage(saveError), true)
    }
  }

  async function handleSubscribe() {
    try {
      await pushSubscription.subscribe()
      showToast('Les notifications de rappel sont activées sur cet appareil.')
    } catch (subscribeError) {
      showToast(getErrorMessage(subscribeError), true)
    }
  }

  function openCreate(day: number, startMinute: number) {
    setEditingSlot(null)
    setFormError('')
    setDraft({
      matiere: subjects[0]?.id ?? '',
      weekday: day,
      start_minute: startMinute,
      duration_minutes: defaultDuration(startMinute),
    })
    setDialogOpen(true)
  }

  function openEdit(slot: StudySlot) {
    setEditingSlot(slot)
    setFormError('')
    setDraft({
      matiere: slot.matiere,
      weekday: slot.weekday,
      start_minute: slot.start_minute,
      duration_minutes: slot.duration_minutes,
    })
    setSelectedDay(slot.weekday)
    setDialogOpen(true)
  }

  function handleEmptyHour(
    day: number,
    hour: number,
    event: MouseEvent<HTMLButtonElement>,
  ) {
    const rect = event.currentTarget.getBoundingClientRect()
    const clickedMinutes = event.detail === 0
      ? 0
      : Math.round(((event.clientY - rect.top) / rect.height) * 60 / 15) * 15
    const minuteInHour = Math.max(0, Math.min(45, clickedMinutes))
    openCreate(day, hour * 60 + minuteInHour)
  }

  function validateDraft(): string {
    if (!subjects.some((subject) => subject.id === draft.matiere)) {
      return 'Sélectionnez une matière de votre espace.'
    }
    if (!Number.isInteger(draft.weekday) || draft.weekday < 0 || draft.weekday > 6) {
      return 'Le jour doit être compris entre lundi et dimanche.'
    }
    if (
      !Number.isInteger(draft.start_minute)
      || draft.start_minute < 0
      || draft.start_minute > 1439
      || draft.start_minute % 15 !== 0
    ) {
      return 'L’heure de début doit être un multiple de 15 minutes entre 00:00 et 23:45.'
    }
    if (!Number.isInteger(draft.duration_minutes) || draft.duration_minutes < 15 || draft.duration_minutes % 15 !== 0) {
      return 'La durée doit être d’au moins 15 minutes et un multiple de 15.'
    }
    if (draft.start_minute + draft.duration_minutes > 1440) {
      return 'Le créneau doit se terminer avant ou à 24:00.'
    }
    const overlaps = slots.some((slot) => (
      slot.id !== editingSlot?.id
      && slot.weekday === draft.weekday
      && slot.start_minute < draft.start_minute + draft.duration_minutes
      && slot.start_minute + slot.duration_minutes > draft.start_minute
    ))
    if (overlaps) return 'Ce créneau chevauche un autre créneau de la même journée.'
    return ''
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationError = validateDraft()
    if (validationError) {
      setFormError(validationError)
      return
    }

    setFormError('')
    try {
      if (editingSlot) {
        await update(editingSlot.id, draft)
        showToast('Le créneau a été modifié.')
      } else {
        await create(draft)
        showToast('Le créneau a été ajouté.')
      }
      setSelectedDay(draft.weekday)
      setDialogOpen(false)
    } catch (saveError) {
      const message = getErrorMessage(saveError)
      setFormError(message)
      showToast(message, true)
    }
  }

  async function handleDelete() {
    if (!editingSlot) return
    const subjectName = subjects.find((subject) => subject.id === editingSlot.matiere)?.name ?? 'ce créneau'
    if (!window.confirm(`Supprimer le créneau « ${subjectName} » du ${weekdays[editingSlot.weekday]} ?`)) return
    try {
      await remove(editingSlot.id)
      setDialogOpen(false)
      showToast('Le créneau a été supprimé.')
    } catch (deleteError) {
      const message = getErrorMessage(deleteError)
      setFormError(message)
      showToast(message, true)
    }
  }

  const weeklyTotals = subjects.map((subject) => ({
    subject,
    minutes: slots
      .filter((slot) => slot.matiere === subject.id)
      .reduce((total, slot) => total + slot.duration_minutes, 0),
  })).filter((entry) => entry.minutes > 0)

  return (
    <main className="planning-page">
      <div className="planning-content">
        <div className="planning-heading">
          <div className="planning-heading-title">
            <span className="eyebrow">ORGANISATION PERSONNELLE</span>
            <h1><CalendarDays size={28} aria-hidden="true" /> Mon planning</h1>
            <p>{student.email}</p>
          </div>
          <div className="planning-heading-actions">
            <button className="secondary-button" type="button" onClick={onNavigateBack}>
              <ArrowLeft size={17} aria-hidden="true" />
              Tableau de bord
            </button>
            <button className="secondary-button" type="button" onClick={onLogout} disabled={loggingOut}>
              <LogOut size={17} aria-hidden="true" />
              {loggingOut ? 'Déconnexion…' : 'Déconnexion'}
            </button>
          </div>
        </div>

        {logoutError && <p className="form-error planning-alert" role="alert">{logoutError}</p>}
        {heartbeatError && <p className="form-error planning-alert" role="alert">{heartbeatError}</p>}
        {subjectsError && (
          <div className="planning-alert-row">
            <p className="form-error planning-alert" role="alert">{subjectsError}</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setSubjectsError('')
                setSubjectsLoading(true)
                setSubjectsRetry((attempt) => attempt + 1)
              }}
            >
              Réessayer
            </button>
          </div>
        )}

        <section className="planning-card" aria-labelledby="weekly-planning-title">
          <div className="planning-section-heading">
            <div>
              <span className="eyebrow">VOTRE SEMAINE</span>
              <h2 id="weekly-planning-title">Créneaux d’étude</h2>
              <p>Cliquez sur une plage horaire pour ajouter une séance.</p>
            </div>
            <button
              className="primary-button planning-add-button"
              type="button"
              onClick={() => openCreate(selectedDay, 360)}
              disabled={subjectsLoading || subjects.length === 0}
            >
              <Plus size={17} aria-hidden="true" />
              Ajouter un créneau
            </button>
          </div>

          {error && (
            <div className="planning-alert-row">
              <p className="form-error planning-alert" role="alert">{error}</p>
              <button className="secondary-button" type="button" onClick={() => void reload()}>
                Réessayer
              </button>
            </div>
          )}

          {loading || subjectsLoading ? (
            <div className="planning-loading" role="status">Chargement de votre planning…</div>
          ) : (
            <>
              <div className="planning-desktop-layout">
                <div className="planning-grid-scroll" ref={gridRef} aria-label="Planning hebdomadaire, de minuit à minuit">
                  <div className="planning-week-grid">
                    <div className="planning-week-corner">HEURE</div>
                    {weekdays.map((day, index) => (
                      <div className="planning-day-heading" key={day} style={{ gridColumn: index + 2, gridRow: 1 }}>
                        {day}
                      </div>
                    ))}
                    <div className="planning-hours-column">
                      {hours.map((hour) => (
                        <div className="planning-hour-label" key={hour}>{formatMinutes(hour * 60)}</div>
                      ))}
                    </div>
                    {weekdays.map((day, dayIndex) => {
                      const daySlots = slots.filter((slot) => slot.weekday === dayIndex)
                      return (
                        <div className="planning-day-column" key={day} style={{ gridColumn: dayIndex + 2, gridRow: 2 }}>
                          {hours.map((hour) => (
                            <button
                              className="planning-hour-target"
                              key={hour}
                              type="button"
                              aria-label={`Ajouter un créneau ${day.toLocaleLowerCase('fr-FR')} à partir de ${formatMinutes(hour * 60)}`}
                              onClick={(event) => handleEmptyHour(dayIndex, hour, event)}
                              disabled={subjects.length === 0}
                            />
                          ))}
                          {daySlots.map((slot) => {
                            const subject = subjects.find((item) => item.id === slot.matiere)
                            const start = formatMinutes(slot.start_minute)
                            const end = formatMinutes(slot.start_minute + slot.duration_minutes)
                            return (
                              <button
                                className="planning-slot"
                                key={slot.id}
                                type="button"
                                style={{
                                  top: `${slot.start_minute * hourHeight / 60}px`,
                                  height: `${slot.duration_minutes * hourHeight / 60}px`,
                                  '--slot-accent': getSubjectColor(subjects, slot.matiere),
                                } as SlotStyle}
                                aria-label={`${subject?.name ?? 'Matière'}, ${day.toLocaleLowerCase('fr-FR')} de ${start} à ${end}`}
                                title={`${subject?.name ?? 'Matière'} · ${start}–${end}`}
                                onClick={() => openEdit(slot)}
                              >
                                <span className="planning-slot-name">{subject?.name ?? 'Matière indisponible'}</span>
                                <span className="planning-slot-time">{start}–{end}</span>
                              </button>
                            )
                          })}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="planning-mobile-layout">
                <div className="planning-day-tabs" role="tablist" aria-label="Jour du planning">
                  {weekdays.map((day, index) => (
                    <button
                      className={selectedDay === index ? 'planning-day-tab active' : 'planning-day-tab'}
                      key={day}
                      id={`planning-day-tab-${index}`}
                      type="button"
                      role="tab"
                      aria-selected={selectedDay === index}
                      aria-controls="planning-day-panel"
                      onClick={() => setSelectedDay(index)}
                    >
                      {day.slice(0, 3)}
                    </button>
                  ))}
                </div>
                <div
                  className="planning-mobile-day"
                  id="planning-day-panel"
                  role="tabpanel"
                  aria-labelledby={`planning-day-tab-${selectedDay}`}
                >
                  {hours.map((hour) => {
                    const hourSlots = slots.filter((slot) => (
                      slot.weekday === selectedDay && Math.floor(slot.start_minute / 60) === hour
                    ))
                    return (
                      <div className="planning-mobile-hour" key={hour}>
                        <span className="planning-mobile-time">{formatMinutes(hour * 60)}</span>
                        <button
                          className="planning-mobile-empty"
                          type="button"
                          aria-label={`Ajouter un créneau ${weekdays[selectedDay].toLocaleLowerCase('fr-FR')} à ${formatMinutes(hour * 60)}`}
                          onClick={() => openCreate(selectedDay, hour * 60)}
                          disabled={subjects.length === 0}
                        >
                          <Plus size={15} aria-hidden="true" />
                          <span>Ajouter</span>
                        </button>
                        {hourSlots.map((slot) => {
                          const subject = subjects.find((item) => item.id === slot.matiere)
                          const end = formatMinutes(slot.start_minute + slot.duration_minutes)
                          return (
                            <button
                              className="planning-mobile-slot"
                              key={slot.id}
                              type="button"
                              style={{ '--slot-accent': getSubjectColor(subjects, slot.matiere) } as SlotStyle}
                              aria-label={`${subject?.name ?? 'Matière'}, ${formatMinutes(slot.start_minute)} à ${end}`}
                              onClick={() => openEdit(slot)}
                            >
                              <span>{subject?.name ?? 'Matière indisponible'}</span>
                              <small>{formatMinutes(slot.start_minute)}–{end}</small>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </section>

        <section className="planning-card planning-totals" aria-labelledby="planning-totals-title">
          <div className="planning-section-heading">
            <div>
              <span className="eyebrow">TEMPS PROGRAMMÉ</span>
              <h2 id="planning-totals-title">Total hebdomadaire</h2>
            </div>
            <Clock3 size={20} aria-hidden="true" />
          </div>
          {weeklyTotals.length > 0 ? (
            <ul className="planning-total-list">
              {weeklyTotals.map(({ subject, minutes }) => (
                <li key={subject.id}>
                  <span className="planning-total-subject">
                    <span
                      className="planning-color-dot"
                      style={{ backgroundColor: getSubjectColor(subjects, subject.id) }}
                      aria-hidden="true"
                    />
                    {subject.name}
                  </span>
                  <strong>{formatDuration(minutes)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="planning-empty-total">Ajoutez un créneau pour voir le temps prévu par matière.</p>
          )}
        </section>

        <section className="planning-card planning-reminders" aria-labelledby="planning-reminders-title">
          <div className="planning-section-heading">
            <div>
              <span className="eyebrow">RESTEZ À L’HEURE</span>
              <h2 id="planning-reminders-title">Rappels</h2>
              <p>Recevez un rappel avant le début de vos séances.</p>
            </div>
            <Clock3 size={20} aria-hidden="true" />
          </div>

          {settingsLoading ? (
            <div className="planning-loading" role="status">Chargement des paramètres de rappel…</div>
          ) : (
            <div className="planning-reminder-settings">
              <div className="planning-reminder-control">
                <div>
                  <strong>Activer les rappels</strong>
                  <p>Les rappels locaux s’affichent lorsque cette page reste ouverte.</p>
                </div>
                <button
                  className="planning-switch"
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  aria-label="Activer les rappels"
                  disabled={settingsSaving}
                  onClick={() => void saveReminderChanges({ enabled: !settings.enabled })}
                >
                  <span className="planning-switch-thumb" />
                </button>
              </div>

              <label className="form-field planning-reminder-interval">
                <span>Me prévenir</span>
                <Select
                  value={String(settings.minutes_before)}
                  onValueChange={(value) => {
                    const minutes = reminderIntervals.find((interval) => String(interval) === value)
                    if (minutes !== undefined) void saveReminderChanges({ minutes_before: minutes })
                  }}
                  disabled={settingsSaving}
                >
                  <SelectTrigger aria-label="Minutes avant le début">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reminderIntervals.map((minutes) => (
                      <SelectItem key={minutes} value={String(minutes)}>{minutes} minutes avant</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              <p className="planning-timezone">
                Fuseau horaire détecté : <strong>{browserTimezone}</strong>
              </p>

              {settingsError && (
                <div className="planning-alert-row">
                  <p className="form-error planning-alert" role="alert">{settingsError}</p>
                  <button className="secondary-button" type="button" onClick={() => void reloadSettings()}>
                    Réessayer
                  </button>
                </div>
              )}

              <div className="planning-push-area">
                <div>
                  <strong>Notifications sur cet appareil</strong>
                  {!pushSubscription.supported ? (
                    <p role="status">Les notifications push ne sont pas prises en charge par ce navigateur. Les rappels locaux restent disponibles tant que la page est ouverte.</p>
                  ) : pushSubscription.permission === 'denied' ? (
                    <p role="alert">Permission refusée. Pour les réactiver, autorisez les notifications pour ce site dans les paramètres de confidentialité de votre navigateur.</p>
                  ) : pushSubscription.subscribed ? (
                    <p role="status">Notifications activées sur cet appareil.</p>
                  ) : (
                    <p>Autorisez les notifications pour recevoir des rappels même lorsque la page est fermée.</p>
                  )}
                  {appleMobileDevice && (
                    <p className="planning-platform-hint">
                      Sur iPhone ou iPad, ajoutez d’abord l’application à l’écran d’accueil pour recevoir les notifications.
                    </p>
                  )}
                </div>
                {pushSubscription.supported
                  && pushSubscription.permission !== 'denied'
                  && !pushSubscription.subscribed && (
                    <button
                      className="secondary-button planning-push-button"
                      type="button"
                      onClick={() => void handleSubscribe()}
                      disabled={pushSubscription.busy}
                    >
                      {pushSubscription.busy ? 'Activation…' : 'Activer les notifications'}
                    </button>
                  )}
              </div>
              {pushSubscription.error && <p className="form-error planning-alert" role="alert">{pushSubscription.error}</p>}
            </div>
          )}
        </section>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="planning-slot-dialog">
          <div className="planning-dialog-heading">
            <div>
              <DialogTitle>{editingSlot ? 'Modifier le créneau' : 'Ajouter un créneau'}</DialogTitle>
              <DialogDescription>Définissez la matière, le jour et la durée de votre séance.</DialogDescription>
            </div>
            <DialogClose className="planning-dialog-close" aria-label="Fermer">
              <X size={18} aria-hidden="true" />
            </DialogClose>
          </div>
          <form className="planning-form" onSubmit={(event) => void handleSave(event)} noValidate>
            <label className="form-field">
              <span>Matière</span>
              <Select
                value={draft.matiere}
                onValueChange={(matiere) => setDraft((current) => ({ ...current, matiere }))}
                disabled={subjectsLoading || subjects.length === 0}
              >
                <SelectTrigger aria-label="Matière">
                  <SelectValue placeholder="Choisir une matière" />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((subject) => (
                    <SelectItem key={subject.id} value={subject.id}>{subject.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="form-field">
              <span>Jour</span>
              <select
                value={draft.weekday}
                onChange={(event) => setDraft((current) => ({ ...current, weekday: Number(event.target.value) }))}
              >
                {weekdays.map((day, index) => <option value={index} key={day}>{day}</option>)}
              </select>
            </label>

            <div className="planning-form-row">
              <label className="form-field">
                <span>Début</span>
                <input
                  type="time"
                  step={900}
                  value={formatMinutes(draft.start_minute)}
                  onChange={(event) => {
                    const [hour, minute] = event.target.value.split(':').map(Number)
                    if (Number.isInteger(hour) && Number.isInteger(minute)) {
                      setDraft((current) => ({ ...current, start_minute: hour * 60 + minute }))
                    }
                  }}
                  required
                />
              </label>
              <label className="form-field">
                <span>Durée (heures)</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={1}
                  value={Math.floor(draft.duration_minutes / 60)}
                  onChange={(event) => {
                    const nextHours = Number(event.target.value)
                    if (Number.isInteger(nextHours) && nextHours >= 0 && nextHours <= 24) {
                      setDraft((current) => ({
                        ...current,
                        duration_minutes: nextHours * 60 + current.duration_minutes % 60,
                      }))
                    }
                  }}
                  required
                />
              </label>
            </div>
            <label className="form-field">
              <span>Minutes supplémentaires</span>
              <select
                value={draft.duration_minutes % 60}
                onChange={(event) => setDraft((current) => ({
                  ...current,
                  duration_minutes: Math.floor(current.duration_minutes / 60) * 60 + Number(event.target.value),
                }))}
              >
                {[0, 15, 30, 45].map((minute) => <option key={minute} value={minute}>{minute} min</option>)}
              </select>
            </label>

            {formError && <p className="form-error" role="alert">{formError}</p>}
            {!subjectsLoading && subjects.length === 0 && !subjectsError && (
              <p className="form-error" role="alert">Aucune matière n’est disponible dans votre espace.</p>
            )}
            <div className="planning-form-actions">
              {editingSlot && (
                <button
                  className="planning-delete-button"
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={saving}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Supprimer
                </button>
              )}
              <button className="primary-button" type="submit" disabled={saving || subjects.length === 0}>
                {saving ? 'Enregistrement…' : editingSlot ? 'Enregistrer' : 'Ajouter'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {toast && (
        <div className={toast.error ? 'planning-toast error' : 'planning-toast'} role={toast.error ? 'alert' : 'status'}>
          {toast.message}
        </div>
      )}
    </main>
  )
}

export default PlanningPage
