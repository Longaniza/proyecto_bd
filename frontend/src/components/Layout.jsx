import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { pickImage } from '../api/spotify'
import { useAuth } from '../auth/AuthContext'
import NowPlaying from './NowPlaying'
import { useActiveJam } from './jams/ActiveJamContext'
import { ActiveJamProvider } from './jams/ActiveJamProvider'

/** "Escuchando ahora" solo se muestra (y solo consulta Spotify) mientras hay un jam activo. */
function ActiveJamNowPlaying() {
  const { activeJam } = useActiveJam()
  return activeJam ? <NowPlaying jam={activeJam} /> : null
}

export default function Layout() {
  const { user, nombreUsuario, logout } = useAuth()
  const navigate = useNavigate()
  const avatar = pickImage(user?.images, 40)

  // Mientras el backend termina el jam activo, el botón queda deshabilitado.
  const [cerrando, setCerrando] = useState(false)

  async function handleLogout() {
    setCerrando(true)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <nav className="nav">
            <NavLink to="/" end className="nav-home">
              {/* Escudo del Instituto Tecnológico de Tijuana (el mismo archivo que el favicon). */}
              <img src="/favicon.svg" alt="" height="24" className="nav-logo" />
              Inicio
            </NavLink>
            <NavLink to="/jams">Jams</NavLink>
          </nav>

          <div className="user-chip">
            <Link
              to="/perfil"
              className="user-link"
              title="Editar nombre de usuario"
              aria-label={`Tu perfil: ${nombreUsuario}`}
            >
              {avatar ? (
                <img src={avatar} alt="" className="avatar avatar-sm" />
              ) : (
                <span className="avatar avatar-sm avatar-fallback" aria-hidden="true">
                  {nombreUsuario[0] ?? '?'}
                </span>
              )}
              <span className="user-name">{nombreUsuario}</span>
            </Link>
            <button
              type="button"
              className="btn btn-secondary btn-sm logout-button"
              onClick={handleLogout}
              disabled={cerrando}
              aria-label="Cerrar sesión"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                />
              </svg>
              <span className="logout-text">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <ActiveJamProvider>
        <main className="content">
          <ActiveJamNowPlaying />
          <Outlet />
        </main>
      </ActiveJamProvider>
    </div>
  )
}
