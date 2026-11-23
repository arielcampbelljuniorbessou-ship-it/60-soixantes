import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import AuthPage from './pages/AuthPage'
import './App.css'

type Theme = 'light' | 'dark'

function getPreferredTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function App() {
  const [theme, setTheme] = useState<Theme>(getPreferredTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleTheme = () => {
    setTheme((currentTheme) => currentTheme === 'light' ? 'dark' : 'light')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="60 Soixante, accueil">
          <img className="brand-logo" src="/brand-logo.png" alt="60 Soixante" />
        </a>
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
