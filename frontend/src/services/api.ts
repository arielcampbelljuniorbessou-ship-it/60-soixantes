export interface Student {
  id: string
  email: string
  filiere: string
  promo: string
}

export interface Filiere {
  id: string
  name: string
  cycle: string
  level: number
}

export interface Promo {
  id: string
  label: string
}

export interface AuthChoices {
  filieres: Filiere[]
  promos: Promo[]
}

export interface NoteRecord {
  id: string
  matiere: string
  type: 'CC' | 'EXAMEN'
  value: string
  scale: 10 | 20
}

export interface GradeSubject {
  id: string
  name: string
  coefficient: number
  cc_average: number | null
  exam: number | null
  average: number | null
}

export interface StudySubject {
  id: string
  name: string
  coefficient: number
}

export interface AverageSnapshot {
  id: string
  average: number | null
  created_at: string
}

export interface GradeDashboard {
  subjects: GradeSubject[]
  general_average: number | null
  message: string
  history: AverageSnapshot[]
}

export interface NoteInput {
  matiere: string
  type: 'CC' | 'EXAMEN'
  value: number
  scale: 10 | 20
}

export interface StudySlot {
  id: number
  matiere: string
  weekday: number
  start_minute: number
  duration_minutes: number
  created_at: string
  updated_at: string
}

export interface StudySlotInput {
  matiere: string
  weekday: number
  start_minute: number
  duration_minutes: number
}

export interface ReminderSettings {
  enabled: boolean
  minutes_before: 5 | 10 | 15 | 30 | 60
  timezone: string
}

export interface PushSubscriptionPayload {
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function readCsrfCookie(): string | null {
  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith('csrftoken='))
  return cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : null
}

async function ensureCsrfCookie(): Promise<string> {
  const existingToken = readCsrfCookie()
  if (existingToken) {
    return existingToken
  }

  const response = await fetch('/api/auth/csrf/', { credentials: 'include' })
  if (!response.ok) {
    throw new ApiError('Impossible de préparer la protection CSRF.', response.status)
  }

  const token = readCsrfCookie()
  if (!token) {
    throw new Error('Le cookie CSRF n’a pas été reçu. Vérifiez la configuration du serveur.')
  }
  return token
}

function messageFromPayload(payload: unknown): string | null {
  if (typeof payload === 'string') {
    return payload
  }
  if (typeof payload !== 'object' || payload === null) {
    return null
  }

  if ('detail' in payload && typeof payload.detail === 'string') {
    return payload.detail
  }

  const messages = Object.values(payload as Record<string, unknown>)
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === 'string')

  return messages.length > 0 ? messages.join(' ') : null
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    if (!response.ok) {
      throw new ApiError(`La requête a échoué (HTTP ${response.status}).`, response.status)
    }
    throw new Error('Le serveur a retourné une réponse invalide.')
  }

  if (!response.ok) {
    throw new ApiError(
      messageFromPayload(payload) ?? `La requête a échoué (HTTP ${response.status}).`,
      response.status,
    )
  }
  return payload as T
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method)) {
    headers.set('X-CSRFToken', await ensureCsrfCookie())
  }

  const response = await fetch(path, {
    ...init,
    method,
    headers,
    credentials: 'include',
  })
  return parseResponse<T>(response)
}

export async function fetchAuthChoices(): Promise<AuthChoices> {
  return request<AuthChoices>('/api/academics/choices/')
}

export async function fetchCurrentStudent(): Promise<Student | null> {
  const response = await fetch('/api/auth/me/', {
    headers: { Accept: 'application/json' },
    credentials: 'include',
  })
  if (response.status === 401 || response.status === 403) {
    return null
  }
  const result = await parseResponse<Student | { authenticated: false }>(response)
  return 'authenticated' in result ? null : result
}

export async function fetchNotes(): Promise<NoteRecord[]> {
  return request<NoteRecord[]>('/api/grades/notes/')
}

export async function fetchGradeDashboard(): Promise<GradeDashboard> {
  return request<GradeDashboard>('/api/grades/dashboard/')
}

export async function createNote(note: NoteInput): Promise<NoteRecord> {
  return request<NoteRecord>('/api/grades/notes/', {
    method: 'POST',
    body: JSON.stringify(note),
  })
}

export async function updateNote(id: string, note: NoteInput): Promise<NoteRecord> {
  return request<NoteRecord>(`/api/grades/notes/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: JSON.stringify(note),
  })
}

export async function deleteNote(id: string): Promise<void> {
  await request<void>(`/api/grades/notes/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
  })
}

export async function fetchStudySlots(): Promise<StudySlot[]> {
  return request<StudySlot[]>('/api/planning/slots/')
}

export async function fetchStudySubjects(): Promise<StudySubject[]> {
  return request<StudySubject[]>('/api/academics/subjects/')
}

export async function createStudySlot(slot: StudySlotInput): Promise<StudySlot> {
  return request<StudySlot>('/api/planning/slots/', {
    method: 'POST',
    body: JSON.stringify(slot),
  })
}

export async function updateStudySlot(
  id: number,
  slot: Partial<StudySlotInput>,
): Promise<StudySlot> {
  return request<StudySlot>(`/api/planning/slots/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: JSON.stringify(slot),
  })
}

export async function deleteStudySlot(id: number): Promise<void> {
  await request<void>(`/api/planning/slots/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
  })
}

export async function fetchReminderSettings(): Promise<ReminderSettings> {
  return request<ReminderSettings>('/api/planning/reminder-settings/')
}

export async function updateReminderSettings(
  settings: ReminderSettings,
): Promise<ReminderSettings> {
  return request<ReminderSettings>('/api/planning/reminder-settings/', {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
}

export async function fetchVapidPublicKey(): Promise<string> {
  const response = await request<{ public_key: string }>('/api/planning/push/public-key/')
  return response.public_key
}

export async function subscribePushSubscription(
  subscription: PushSubscriptionPayload,
): Promise<void> {
  await request<{ detail: string }>('/api/planning/push/subscribe/', {
    method: 'POST',
    body: JSON.stringify(subscription),
  })
}

export async function unsubscribePushSubscription(endpoint: string): Promise<void> {
  await request<void>('/api/planning/push/unsubscribe/', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  })
}

export async function sendHeartbeat(): Promise<void> {
  await request<void>('/api/planning/heartbeat/', { method: 'POST' })
}

export async function login(email: string, password: string): Promise<Student> {
  return request<Student>('/api/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function register(
  email: string,
  password: string,
  filiere: string,
  promo: string,
): Promise<Student> {
  return request<Student>('/api/auth/register/', {
    method: 'POST',
    body: JSON.stringify({ email, password, filiere, promo }),
  })
}

export async function logout(): Promise<void> {
  await request<{ detail: string }>('/api/auth/logout/', { method: 'POST' })
}
