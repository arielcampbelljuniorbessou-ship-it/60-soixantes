import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { motion } from 'framer-motion'
import { Activity, LogOut, Move3d, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import GradeCalculatorChat from '../chatbot/GradeCalculatorChat'

import {
  ApiError,
  createNote,
  deleteNote,
  fetchGradeDashboard,
  fetchNotes,
  updateNote,
  type GradeDashboard,
  type NoteInput,
  type NoteRecord,
  type Student,
} from '../services/api'

interface DashboardPageProps {
  student: Student
  loggingOut: boolean
  logoutError: string
  heartbeatError: string
  onLogout: () => void
}

interface SubjectCardProps {
  subject: GradeDashboard['subjects'][number]
  notes: NoteRecord[]
  saving: boolean
  onSave: (id: string | null, note: NoteInput) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}

interface GradeDraft {
  value: string
  scale: 10 | 20
}

interface TrendPoint {
  average: number
  label: string
  created_at: string
}

interface ProjectedPoint {
  x: number
  y: number
  depth: number
}

function scoreScale(value: string): 10 | 20 {
  return value === '10' ? 10 : 20
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message
  }
  return 'Une erreur inattendue est survenue. Réessayez.'
}

function formatScore(value: number | null): string {
  return value === null
    ? '—'
    : value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function scoreLevel(value: number | null): string {
  if (value === null) return 'score-empty'
  if (value < 10) return 'score-low'
  if (value < 13) return 'score-acceptable'
  if (value < 15) return 'score-good'
  return 'score-excellent'
}

function Evolution3D({ data }: { data: TrendPoint[] }) {
  const [yaw, setYaw] = useState(-18)
  const [pitch, setPitch] = useState(16)
  const [zoom, setZoom] = useState(1)
  const [hovered, setHovered] = useState<number | null>(null)
  const dragging = useRef<{ x: number; y: number } | null>(null)

  const yawRadians = yaw * Math.PI / 180
  const pitchRadians = pitch * Math.PI / 180

  function project(worldX: number, worldY: number, worldZ: number): ProjectedPoint {
    const rotatedX = worldX * Math.cos(yawRadians) - worldZ * Math.sin(yawRadians)
    const afterZ = worldX * Math.sin(yawRadians) + worldZ * Math.cos(yawRadians)
    const rotatedY = worldY * Math.cos(pitchRadians) - afterZ * Math.sin(pitchRadians)
    const finalZ = worldY * Math.sin(pitchRadians) + afterZ * Math.cos(pitchRadians)
    const perspective = 0.82 + (finalZ + 180) / 900

    return {
      x: 320 + rotatedX * zoom * perspective,
      y: 152 - rotatedY * zoom * perspective,
      depth: finalZ,
    }
  }

  const points = data.map((item, index) => {
    const worldX = data.length === 1 ? 0 : (index / (data.length - 1) - 0.5) * 430
    const worldY = (item.average - 10) * 7.2
    return project(worldX, worldY, 0)
  })

  const gridLines: { key: string; d: string }[] = []
  for (let i = 0; i <= 6; i += 1) {
    const x = -215 + i * (430 / 6)
    const a = project(x, -72, -110)
    const b = project(x, -72, 110)
    gridLines.push({ key: `depth-${i}`, d: `M ${a.x} ${a.y} L ${b.x} ${b.y}` })
  }
  for (let i = 0; i <= 4; i += 1) {
    const z = -110 + i * 55
    const a = project(-215, -72, z)
    const b = project(215, -72, z)
    gridLines.push({ key: `width-${i}`, d: `M ${a.x} ${a.y} L ${b.x} ${b.y}` })
  }

  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const baseLeft = project(-215, -72, 110)
  const baseRight = project(215, -72, 110)
  const lineArea = points.length > 0
    ? `${linePath} L ${baseRight.x} ${baseRight.y} L ${baseLeft.x} ${baseLeft.y} Z`
    : ''

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    dragging.current = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragging.current) {
      const rect = event.currentTarget.getBoundingClientRect()
      const pointerX = (event.clientX - rect.left) * 640 / rect.width
      const pointerY = (event.clientY - rect.top) * 260 / rect.height
      let closest: number | null = null
      let closestDistance = 24
      points.forEach((point, index) => {
        const distance = Math.hypot(point.x - pointerX, point.y - pointerY)
        if (distance < closestDistance) {
          closest = index
          closestDistance = distance
        }
      })
      setHovered(closest)
      return
    }

    const deltaX = event.clientX - dragging.current.x
    const deltaY = event.clientY - dragging.current.y
    setYaw((current) => Math.max(-55, Math.min(55, current + deltaX * 0.28)))
    setPitch((current) => Math.max(-5, Math.min(38, current - deltaY * 0.22)))
    dragging.current = { x: event.clientX, y: event.clientY }
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    dragging.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  function handleWheel(event: ReactWheelEvent<SVGSVGElement>) {
    event.preventDefault()
    setZoom((current) => Math.max(0.82, Math.min(1.28, current - event.deltaY * 0.0006)))
  }

  return (
    <div className="evolution-3d">
      <div className="evolution-3d-toolbar" aria-label="Contrôles du graphique 3D">
        <span><Move3d size={14} aria-hidden="true" /> Faites glisser pour pivoter</span>
        <button
          type="button"
          className="chart-reset-button"
          onClick={() => {
            setYaw(-18)
            setPitch(16)
            setZoom(1)
          }}
        >
          <RotateCcw size={14} aria-hidden="true" />
          Réinitialiser
        </button>
      </div>
      <svg
        className="evolution-3d-svg"
        viewBox="0 0 640 260"
        role="img"
        aria-label="Graphique 3D interactif de l'évolution de la moyenne générale"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!dragging.current) setHovered(null)
        }}
        onWheel={handleWheel}
      >
        <defs>
          <linearGradient id="evolution-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.30" />
            <stop offset="100%" stopColor="var(--blue)" stopOpacity="0.02" />
          </linearGradient>
          <filter id="evolution-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g className="evolution-grid">
          {gridLines.map((line) => (
            <path key={line.key} d={line.d} />
          ))}
        </g>

        {[0, 5, 10, 15, 20].map((value) => {
          const point = project(-215, (value - 10) * 7.2, -110)
          return (
            <g key={value}>
              <text x={point.x - 12} y={point.y + 4} textAnchor="end">{value}</text>
              <circle cx={point.x} cy={point.y} r="1.5" />
            </g>
          )
        })}

        {points.length > 1 && (
          <>
            <path className="evolution-area" d={lineArea} />
            <path className="evolution-glow" d={linePath} />
            <path className="evolution-line" d={linePath} />
          </>
        )}

        {points.map((point, index) => (
          <g key={data[index].created_at}>
            <circle className="evolution-point-shadow" cx={point.x} cy={point.y + 2} r={hovered === index ? 8 : 5} />
            <circle className={hovered === index ? 'evolution-point active' : 'evolution-point'} cx={point.x} cy={point.y} r={hovered === index ? 6 : 4} />
          </g>
        ))}

        {hovered !== null && points[hovered] && (
          <g className="evolution-tooltip" transform={`translate(${Math.min(530, Math.max(10, points[hovered].x - 58))}, ${Math.max(10, points[hovered].y - 48)})`}>
            <rect width="116" height="36" rx="8" />
            <text x="58" y="14" textAnchor="middle">{formatScore(data[hovered].average)} / 20</text>
            <text className="evolution-tooltip-date" x="58" y="28" textAnchor="middle">{data[hovered].label}</text>
          </g>
        )}

        {data.map((item, index) => {
          if (data.length > 7 && index % Math.ceil(data.length / 7) !== 0 && index !== data.length - 1) return null
          const point = project(data.length === 1 ? 0 : (index / (data.length - 1) - 0.5) * 430, -72, 110)
          return (
            <text className="evolution-x-label" key={`label-${item.created_at}`} x={point.x} y={point.y + 18} textAnchor="middle">
              {item.label.split(',')[0]}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

function SubjectCard({ subject, notes, saving, onSave, onDelete }: SubjectCardProps) {
  const ccNotes = notes.filter((note) => note.matiere === subject.id && note.type === 'CC')
  const examNote = notes.find((note) => note.matiere === subject.id && note.type === 'EXAMEN')
  const [newCcValue, setNewCcValue] = useState('')
  const [newCcScale, setNewCcScale] = useState<10 | 20>(20)
  const [ccDrafts, setCcDrafts] = useState<Record<string, GradeDraft>>({})
  const [examValue, setExamValue] = useState(examNote?.value ?? '')

  useEffect(() => {
    setCcDrafts(Object.fromEntries(
      ccNotes.map((note) => [note.id, { value: note.value, scale: note.scale }]),
    ))
  }, [notes, subject.id])

  useEffect(() => {
    setExamValue(examNote?.value ?? '')
  }, [examNote?.id, examNote?.value])

  async function submitNewCc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const saved = await onSave(null, {
      matiere: subject.id,
      type: 'CC',
      value: Number(newCcValue),
      scale: newCcScale,
    })
    if (saved) {
      setNewCcValue('')
    }
  }

  async function submitCcEdit(event: FormEvent<HTMLFormElement>, note: NoteRecord) {
    event.preventDefault()
    const draft = ccDrafts[note.id] ?? { value: note.value, scale: note.scale }
    await onSave(note.id, {
      matiere: subject.id,
      type: 'CC',
      value: Number(draft.value),
      scale: draft.scale,
    })
  }

  async function submitExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await onSave(examNote?.id ?? null, {
      matiere: subject.id,
      type: 'EXAMEN',
      value: Number(examValue),
      scale: 20,
    })
  }

  return (
    <article className="subject-card" id={`subject-${subject.id}`}>
      <header className="subject-header">
        <div>
          <h3>{subject.name}</h3>
          <span className="subject-coefficient">{subject.coefficient} crédits</span>
        </div>
        <div className={`subject-average ${scoreLevel(subject.average)}`} aria-label={`Moyenne ${formatScore(subject.average)} sur 20`}>
          <span>{formatScore(subject.average)}</span>
          <small>/ 20</small>
        </div>
      </header>

      <div className="subject-breakdown">
        <div>
          <span>Moyenne des CC</span>
          <strong>{formatScore(subject.cc_average)}<small>{subject.cc_average === null ? '' : ' / 20'}</small></strong>
        </div>
        <div>
          <span>Examen</span>
          <strong>{formatScore(subject.exam)}<small>{subject.exam === null ? '' : ' / 20'}</small></strong>
        </div>
      </div>

      <section className="grade-section" aria-label={`Contrôles continus — ${subject.name}`}>
        <div className="grade-section-title">
          <h4>Contrôle continu</h4>
          <span>{ccNotes.length} note{ccNotes.length === 1 ? '' : 's'}</span>
        </div>

        {ccNotes.map((note, index) => {
          const draft = ccDrafts[note.id] ?? { value: note.value, scale: note.scale }
          return (
            <form
              className="grade-entry saved-grade-entry"
              key={note.id}
              onSubmit={(event) => void submitCcEdit(event, note)}
            >
              <span className="grade-entry-label">CC {index + 1}</span>
              <label className="visually-hidden" htmlFor={`cc-${note.id}`}>Note du contrôle continu {index + 1}</label>
              <input
                id={`cc-${note.id}`}
                type="number"
                min="0"
                max={draft.scale}
                step="0.01"
                value={draft.value}
                onChange={(event) => setCcDrafts((current) => ({
                  ...current,
                  [note.id]: { ...draft, value: event.target.value },
                }))}
                required
              />
              <label className="visually-hidden" htmlFor={`cc-scale-${note.id}`}>Barème du contrôle continu {index + 1}</label>
              <select
                id={`cc-scale-${note.id}`}
                value={draft.scale}
                onChange={(event) => setCcDrafts((current) => ({
                  ...current,
                  [note.id]: { ...draft, scale: scoreScale(event.target.value) },
                }))}
                aria-label={`Barème du contrôle continu ${index + 1}`}
              >
                <option value={10}>/ 10</option>
                <option value={20}>/ 20</option>
              </select>
              <div className="grade-entry-actions">
                <button type="submit" className="small-button" disabled={saving}>Enregistrer</button>
                <button
                  type="button"
                  className="delete-note-button"
                  onClick={() => void onDelete(note.id)}
                  disabled={saving}
                  aria-label={`Supprimer la note CC ${index + 1}`}
                  title="Supprimer cette note"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
          )
        })}

        <form className="grade-entry new-grade-entry" onSubmit={(event) => void submitNewCc(event)}>
          <span className="grade-entry-label">Nouveau CC</span>
          <label className="visually-hidden" htmlFor={`new-cc-${subject.id}`}>Note du nouveau contrôle continu</label>
          <input
            id={`new-cc-${subject.id}`}
            type="number"
            min="0"
            max={newCcScale}
            step="0.01"
            value={newCcValue}
            onChange={(event) => setNewCcValue(event.target.value)}
            placeholder="Note"
            required
          />
          <label className="visually-hidden" htmlFor={`new-cc-scale-${subject.id}`}>Barème du nouveau contrôle continu</label>
          <select
            id={`new-cc-scale-${subject.id}`}
            value={newCcScale}
            onChange={(event) => setNewCcScale(scoreScale(event.target.value))}
          >
            <option value={10}>/ 10</option>
            <option value={20}>/ 20</option>
          </select>
          <button type="submit" className="icon-button" disabled={saving} aria-label={`Ajouter un contrôle continu à ${subject.name}`}>
            <Plus size={17} aria-hidden="true" />
          </button>
        </form>
      </section>

      <section className="grade-section exam-section" aria-label={`Examen — ${subject.name}`}>
        <div className="grade-section-title">
          <h4>Examen</h4>
          <span>sur 20</span>
        </div>
        <form className="grade-entry exam-entry" onSubmit={(event) => void submitExam(event)}>
          <label className="visually-hidden" htmlFor={`exam-${subject.id}`}>Note d’examen de {subject.name} sur 20</label>
          <input
            id={`exam-${subject.id}`}
            type="number"
            min="0"
            max="20"
            step="0.01"
            value={examValue}
            onChange={(event) => setExamValue(event.target.value)}
            placeholder="Saisir une note sur 20"
            required
          />
          <div className="grade-entry-actions">
            <button type="submit" className="small-button" disabled={saving}>Enregistrer</button>
            {examNote && (
              <button
                type="button"
                className="delete-note-button"
                onClick={() => void onDelete(examNote.id)}
                disabled={saving}
                aria-label={`Supprimer la note d’examen de ${subject.name}`}
                title="Supprimer cette note"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </form>
      </section>
    </article>
  )
}

function DashboardPage({
  student,
  loggingOut,
  logoutError,
  heartbeatError,
  onLogout,
}: DashboardPageProps) {
  const [dashboard, setDashboard] = useState<GradeDashboard | null>(null)
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [searchRequest, setSearchRequest] = useState(0)

  async function refreshDashboard() {
    const [nextDashboard, nextNotes] = await Promise.all([
      fetchGradeDashboard(),
      fetchNotes(),
    ])
    setDashboard(nextDashboard)
    setNotes(nextNotes)
  }

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      try {
        const [nextDashboard, nextNotes] = await Promise.all([
          fetchGradeDashboard(),
          fetchNotes(),
        ])
        if (active) {
          setDashboard(nextDashboard)
          setNotes(nextNotes)
        }
      } catch (loadError) {
        if (active) {
          setError(getErrorMessage(loadError))
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadDashboard()
    return () => {
      active = false
    }
  }, [])

  async function saveNote(id: string | null, input: NoteInput): Promise<boolean> {
    setError('')
    setSaving(true)
    try {
      if (id) {
        await updateNote(id, input)
      } else {
        await createNote(input)
      }
      await refreshDashboard()
      return true
    } catch (saveError) {
      setError(getErrorMessage(saveError))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function removeNote(id: string): Promise<boolean> {
    if (!window.confirm('Supprimer cette note ? Cette action est irréversible.')) {
      return false
    }

    setError('')
    setSaving(true)
    try {
      await deleteNote(id)
      await refreshDashboard()
      return true
    } catch (deleteError) {
      setError(getErrorMessage(deleteError))
      return false
    } finally {
      setSaving(false)
    }
  }

  const trendData = dashboard?.history.map((snapshot) => ({
    ...snapshot,
    label: new Date(snapshot.created_at).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  })) ?? []
  const average = dashboard?.general_average ?? null
  const visibleErrors = [...new Set([logoutError, heartbeatError, error].filter(Boolean))]
  const normalizedSearch = submittedSearch.trim().toLocaleLowerCase('fr-FR')
  const filteredSubjects = dashboard?.subjects.filter((subject) =>
    subject.name.toLocaleLowerCase('fr-FR').includes(normalizedSearch),
  ) ?? []

  useEffect(() => {
    if (!normalizedSearch) return
    const subject = dashboard?.subjects.find((item) =>
      item.name.toLocaleLowerCase('fr-FR').includes(normalizedSearch),
    )
    if (subject) {
      document.getElementById(`subject-${subject.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [dashboard, normalizedSearch, searchRequest])

  return (
    <main className="dashboard-page">
      <div className="dashboard-content">
        <div className="dashboard-heading">
          <div>
            <span className="eyebrow">VOTRE ESPACE ÉTUDIANT</span>
            <h1>Hey ça dit quoi ? 👋</h1>
            <p className="dashboard-email">{student.email}</p>
          </div>
          <div className="dashboard-actions">
            <form
              className="subject-search-form"
              onSubmit={(event) => {
                event.preventDefault()
                setSubmittedSearch(searchQuery.trim())
                setSearchRequest((request) => request + 1)
              }}
            >
              <input
                type="search"
                aria-label="Rechercher une matière"
                placeholder="entrez le nom d'une matière"
                value={searchQuery}
                onChange={(event) => {
                  const query = event.target.value
                  setSearchQuery(query)
                  if (!query.trim()) setSubmittedSearch('')
                }}
              />
              <button className="primary-button subject-search-button" type="submit" aria-label="Rechercher">
                <Search size={17} aria-hidden="true" />
                <span className="search-button-label">Rechercher</span>
              </button>
            </form>
            <button className="secondary-button logout-button" type="button" onClick={onLogout} disabled={loggingOut || saving}>
              <LogOut size={17} aria-hidden="true" />
              {loggingOut ? 'Déconnexion…' : 'Déconnexion'}
            </button>
          </div>
        </div>

        {visibleErrors.map((message) => (
          <p className="form-error dashboard-error" key={message} role="alert">{message}</p>
        ))}
        {loading ? (
          <div className="dashboard-loading" role="status">Chargement de vos notes…</div>
        ) : dashboard ? (
          <>
            <motion.section
              className="average-overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              aria-label="Moyenne générale"
            >
              <div>
                <span className="overview-label">Moyenne générale</span>
                <div className={`general-average ${scoreLevel(average)}`}>
                  <span>{formatScore(average)}</span><small>/ 20</small>
                </div>
              </div>
              <div className="average-message">
                <Activity size={20} aria-hidden="true" />
                <p>{dashboard.message || 'Saisissez vos notes pour voir votre moyenne évoluer.'}</p>
              </div>
            </motion.section>

            <section className="chart-grid" aria-label="Graphiques des moyennes">
              <article className="chart-card">
                <div className="section-heading">
                  <div>
                    <h2>Moyennes par matière</h2>
                    <p>Résultats actuels sur 20</p>
                  </div>
                </div>
                <div className="chart-container grade-chart-container">
                  <ol className="grade-chart" aria-label="Moyennes par matière">
                    {dashboard.subjects.map((subject) => (
                      <li className="grade-chart-row" key={subject.id} title={subject.name}>
                        <span className="grade-chart-label">{subject.name}</span>
                        <span className="grade-chart-track" aria-hidden="true">
                          <span
                            className="grade-chart-bar"
                            style={{
                              width: `${subject.average === null ? 0 : Math.max(0, Math.min(20, subject.average)) / 20 * 100}%`,
                            }}
                          />
                        </span>
                        <strong className="grade-chart-score">{formatScore(subject.average)}</strong>
                      </li>
                    ))}
                  </ol>
                </div>
              </article>

              <article className="chart-card">
                <div className="section-heading">
                  <div>
                    <h2>Évolution générale</h2>
                    <p>Après chaque mise à jour de note</p>
                  </div>
                  <Move3d size={17} aria-hidden="true" />
                </div>
                <div className="chart-container">
                  {trendData.length === 0 ? (
                    <p className="chart-empty">L’évolution apparaîtra après votre première note.</p>
                  ) : (
                    <Evolution3D data={trendData as TrendPoint[]} />
                  )}
                </div>
              </article>
            </section>

            <div className="subjects-heading">
              <div>
                <span className="eyebrow">SAISIE ET SUIVI</span>
                <h2>Mes matières</h2>
              </div>
              <span className="grade-rule">CC 40 % · Examen 60 %</span>
            </div>

            <section className="subjects-grid" aria-label="Notes par matière">
              {filteredSubjects.map((subject) => (
                <SubjectCard
                  key={subject.id}
                  subject={subject}
                  notes={notes}
                  saving={saving}
                  onSave={saveNote}
                  onDelete={removeNote}
                />
              ))}
              {filteredSubjects.length === 0 && (
                <p className="subject-search-empty">Aucune matière trouvée.</p>
              )}
            </section>
          </>
        ) : (
          <div className="dashboard-loading" role="status">
            Impossible de charger votre tableau de bord.
          </div>
        )}
      </div>
      <GradeCalculatorChat />
    </main>
  )
}

export default DashboardPage
