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
