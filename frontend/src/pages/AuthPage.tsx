import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BookOpenCheck, LogOut } from 'lucide-react'

import { useHeartbeat } from '../hooks/useHeartbeat'
import { usePushSubscription } from '../hooks/usePushSubscription'
import {
  ApiError,
  fetchAuthChoices,
  fetchCurrentStudent,
  login,
  logout,
  register,
  type AuthChoices,
  type Student,
} from '../services/api'

type Mode = 'login' | 'register'

const DashboardPage = lazy(() => import('./DashboardPage'))
const PlanningPage = lazy(() => import('./PlanningPage'))

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Une erreur inattendue est survenue. Réessayez.'
}

function AuthPage() {
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname)
  const [mode, setMode] = useState<Mode>('login')
  const [choices, setChoices] = useState<AuthChoices | null>(null)
  const [choicesLoading, setChoicesLoading] = useState(false)
  const [choicesLoadError, setChoicesLoadError] = useState('')
  const [choicesRetry, setChoicesRetry] = useState(0)
  const [student, setStudent] = useState<Student | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [filiere, setFiliere] = useState('')
  const [promo, setPromo] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const heartbeat = useHeartbeat(Boolean(student))
  const pushSubscription = usePushSubscription()

  useEffect(() => {
    const handlePopState = () => setCurrentPath(window.location.pathname)
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  function navigate(path: string) {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path)
    }
    setCurrentPath(path)
  }

  useEffect(() => {
    let active = true

    async function loadAuthPage() {
      try {
        const currentStudent = await fetchCurrentStudent()
        if (active) {
          setStudent(currentStudent)
        }
      } catch (loadError) {
        if (active) {
          setError(errorMessage(loadError))
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadAuthPage()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (mode !== 'register' || choices !== null) return

    let active = true

    async function loadRegistrationChoices() {
      try {
        const availableChoices = await fetchAuthChoices()
        if (active) {
          setChoices(availableChoices)
          setFiliere(availableChoices.filieres[0]?.id ?? '')
          setPromo(availableChoices.promos[0]?.id ?? '')
        }
      } catch (loadError) {
        if (active) setChoicesLoadError(errorMessage(loadError))
      } finally {
        if (active) setChoicesLoading(false)
      }
    }

    void loadRegistrationChoices()
    return () => {
      active = false
    }
  }, [choices, choicesRetry, mode])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const signedInStudent = mode === 'login'
        ? await login(email, password)
        : await register(email, password, filiere, promo)
      setStudent(signedInStudent)
      setPassword('')
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLogout() {
    setError('')
    setSubmitting(true)
    try {
      await pushSubscription.unsubscribe()
      await logout()
      setStudent(null)
      setMode('login')
      navigate('/')
    } catch (logoutError) {
      setError(errorMessage(logoutError))
    } finally {
      setSubmitting(false)
    }
  }

  const noRegistrationChoices = mode === 'register'
    && (!choices || choices.filieres.length === 0 || choices.promos.length === 0)

  if (!loading && student) {
    if (currentPath.replace(/\/+$/, '') === '/planning') {
      return (
        <Suspense fallback={<main className="dashboard-page"><div className="dashboard-loading" role="status">Chargement du planning…</div></main>}>
          <PlanningPage
            student={student}
            loggingOut={submitting || pushSubscription.busy}
            logoutError={error}
            heartbeatError={heartbeat.error}
            pushSubscription={pushSubscription}
            onNavigateBack={() => navigate('/')}
            onLogout={() => void handleLogout()}
          />
        </Suspense>
      )
    }

    return (
      <Suspense fallback={<main className="dashboard-page"><div className="dashboard-loading" role="status">Chargement du tableau de bord…</div></main>}>
        <DashboardPage
          student={student}
          loggingOut={submitting || pushSubscription.busy}
          logoutError={error}
          heartbeatError={heartbeat.error}
          onLogout={() => void handleLogout()}
        />
      </Suspense>
    )
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-heading">
          <span className="auth-icon" aria-hidden="true">
            <BookOpenCheck size={22} />
          </span>
          <span className="eyebrow">60 - soixante · VOTRE ESPACE ÉTUDIANT</span>
          <h1 id="auth-title">
            {student ? 'Vous êtes connecté·e' : mode === 'login' ? 'Ravi de vous revoir.' : 'Bienvenue parmi nous.'}
          </h1>
          <p>
            {student
              ? 'Votre session étudiant est active.'
              : mode === 'login'
                ? 'Connectez-vous avec votre adresse e-mail pour retrouver votre espace.'
                : 'Créez votre compte avec votre adresse e-mail.'}
          </p>
        </div>

        {loading ? (
          <div className="auth-status" role="status">Chargement de votre espace…</div>
        ) : student ? (
          <div className="signed-in-panel">
            <div className="student-email">{student.email}</div>
            <p>Votre connexion est sécurisée par une session privée.</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() => void handleLogout()}
              disabled={submitting}
            >
              <LogOut size={17} aria-hidden="true" />
              {submitting ? 'Déconnexion…' : 'Se déconnecter'}
            </button>
          </div>
        ) : (
          <>
            <div className="auth-tabs" role="tablist" aria-label="Accès au compte">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={mode === 'login' ? 'auth-tab active' : 'auth-tab'}
                onClick={() => {
                  setMode('login')
                  setError('')
                }}
              >
                Connexion
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={mode === 'register' ? 'auth-tab active' : 'auth-tab'}
                onClick={() => {
                  setMode('register')
                  setError('')
                  if (choices === null) {
                    setChoicesLoading(true)
                    setChoicesLoadError('')
                  }
                }}
              >
                Inscription
              </button>
            </div>

            <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
              <label className="form-field">
                <span>Adresse e-mail</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="vous@exemple.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>

              <label className="form-field">
                <span>Mot de passe</span>
                <input
                  type="password"
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="8 caractères minimum"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>

              {mode === 'register' && choices && (
                <div className="form-row">
                  <label className="form-field">
                    <span>Filière</span>
                    <select
                      name="filiere"
                      value={filiere}
                      onChange={(event) => setFiliere(event.target.value)}
                      required
                      disabled={choices.filieres.length === 0}
                    >
                      {choices.filieres.length === 0
                        ? <option value="">Aucune filière disponible</option>
                        : choices.filieres.map((choice) => (
                          <option key={choice.id} value={choice.id}>
                            {choice.name} — {choice.cycle} {choice.level}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Promotion</span>
                    <select
                      name="promo"
                      value={promo}
                      onChange={(event) => setPromo(event.target.value)}
                      required
                      disabled={choices.promos.length === 0}
                    >
                      {choices.promos.length === 0
                        ? <option value="">Aucune promotion disponible</option>
                        : choices.promos.map((choice) => (
                          <option key={choice.id} value={choice.id}>{choice.label}</option>
                        ))}
                    </select>
                  </label>
                </div>
              )}

              {mode === 'register' && choicesLoading && (
                <p className="auth-status" role="status">Chargement des filières et promotions…</p>
              )}
              {mode === 'register' && choicesLoadError && (
                <>
                  <p className="form-error" role="alert">{choicesLoadError}</p>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setChoicesLoading(true)
                      setChoicesLoadError('')
                      setChoicesRetry((attempt) => attempt + 1)
                    }}
                  >
                    Réessayer
                  </button>
                </>
              )}
              {error && <p className="form-error" role="alert">{error}</p>}
              {mode === 'register' && choices && noRegistrationChoices && (
                <p className="form-error" role="alert">
                  L’inscription est momentanément indisponible : aucune filière ou promotion n’est configurée.
                </p>
              )}

              <button
                className="primary-button"
                type="submit"
                disabled={
                  loading
                  || submitting
                  || (mode === 'register' && (choicesLoading || choices === null || noRegistrationChoices))
                }
              >
                {submitting
                  ? 'Veuillez patienter…'
                  : mode === 'login'
                    ? 'Se connecter'
                    : 'Créer mon compte'}
                {!submitting && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </form>

            <p className="auth-note">
              Inscription et connexion se font uniquement avec une adresse e-mail.
            </p>
          </>
        )}
      </section>
    </main>
  )
}

export default AuthPage
