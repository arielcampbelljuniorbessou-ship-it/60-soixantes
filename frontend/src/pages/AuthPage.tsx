import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, BookOpenCheck, LogOut } from 'lucide-react'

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
  const [mode, setMode] = useState<Mode>('login')
  const [choices, setChoices] = useState<AuthChoices | null>(null)
  const [student, setStudent] = useState<Student | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [filiere, setFiliere] = useState('')
  const [promo, setPromo] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    let active = true

    async function loadAuthPage() {
      try {
        const [authChoices, currentStudent] = await Promise.all([
          fetchAuthChoices(),
          fetchCurrentStudent(),
        ])
        if (active) {
          setChoices(authChoices)
          setStudent(currentStudent)
          setFiliere(authChoices.filieres[0]?.id ?? '')
          setPromo(authChoices.promos[0]?.id ?? '')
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
      await logout()
      setStudent(null)
      setMode('login')
    } catch (logoutError) {
      setError(errorMessage(logoutError))
    } finally {
      setSubmitting(false)
    }
  }

  const noRegistrationChoices = mode === 'register'
    && (!choices || choices.filieres.length === 0 || choices.promos.length === 0)

  if (!loading && student) {
    return (
      <Suspense fallback={<main className="dashboard-page"><div className="dashboard-loading" role="status">Chargement du tableau de bord…</div></main>}>
        <DashboardPage
          student={student}
          loggingOut={submitting}
          logoutError={error}
          onLogout={() => void handleLogout()}
        />
      </Suspense>
    )
  }

  return (
    <main className="auth-page">
      <motion.section
        className="auth-card"
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        aria-labelledby="auth-title"
      >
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

              {error && <p className="form-error" role="alert">{error}</p>}
              {mode === 'register' && choices && noRegistrationChoices && (
                <p className="form-error" role="alert">
                  L’inscription est momentanément indisponible : aucune filière ou promotion n’est configurée.
                </p>
              )}

              <button
                className="primary-button"
                type="submit"
                disabled={loading || submitting || noRegistrationChoices}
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
      </motion.section>
    </main>
  )
}

export default AuthPage
