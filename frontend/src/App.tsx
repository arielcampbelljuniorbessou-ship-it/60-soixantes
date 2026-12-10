import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Menu, Moon, Sun, X } from 'lucide-react'
import AuthPage from './pages/AuthPage'
import './App.css'

type Theme = 'light' | 'dark'

function getPreferredTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function App() {
  const [theme, setTheme] = useState<Theme>(getPreferredTheme)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const navigationRef = useRef<HTMLElement>(null)
  const navigationButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    if (!navigationOpen) return

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node
        && !navigationRef.current?.contains(event.target)
        && !navigationButtonRef.current?.contains(event.target)
      ) {
        setNavigationOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setNavigationOpen(false)
        navigationButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [navigationOpen])

  const toggleTheme = () => {
    setTheme((currentTheme) => currentTheme === 'light' ? 'dark' : 'light')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-leading">
          <button
            ref={navigationButtonRef}
            className="menu-toggle"
            type="button"
            aria-label={navigationOpen ? 'Fermer le menu de navigation' : 'Ouvrir le menu de navigation'}
            aria-expanded={navigationOpen}
            aria-controls="site-navigation"
            onClick={() => setNavigationOpen((open) => !open)}
          >
            {navigationOpen
              ? <X size={25} strokeWidth={1.5} aria-hidden="true" />
              : <Menu size={25} strokeWidth={1.5} aria-hidden="true" />}
          </button>
          <nav
            ref={navigationRef}
            className="site-navigation"
            id="site-navigation"
            aria-label="Fonctionnalités"
            hidden={!navigationOpen}
          >
            <a
              className="site-navigation-link"
              href="/planning"
              onClick={(event) => {
                event.preventDefault()
                setNavigationOpen(false)
                if (window.location.pathname !== '/planning') {
                  window.history.pushState(null, '', '/planning')
                  window.dispatchEvent(new PopStateEvent('popstate'))
                }
              }}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span>Planning</span>
            </a>
          </nav>
          <a className="brand" href="/" aria-label="60 Soixante, accueil">
            <img className="brand-logo" src="/brand-logo.png" alt="60 Soixante" />
          </a>
        </div>
        <button
          className="theme-toggle"
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Activer le thème sombre' : 'Activer le thème clair'}
          title={theme === 'light' ? 'Thème sombre' : 'Thème clair'}
        >
          {theme === 'light' ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
        </button>
      </header>

      <AuthPage />

      <footer className="footer">
        <span>60 · Soixante</span>
        <span>Un espace dédié aux étudiants</span>
      </footer>
    </div>
  )
}

export default App
