import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { safeReturnTo } from '../auth/spotifyAuth'
import { isSpotifyConfigured } from '../config'

export default function Login() {
  const { login } = useAuth()
  const location = useLocation()
  const [error, setError] = useState(null)
  const [redirecting, setRedirecting] = useState(false)

  const from = location.state?.from
  const returnTo = safeReturnTo(from ? `${from.pathname}${from.search ?? ''}` : '/')

  // Si el usuario vuelve con el botón "atrás" desde Spotify, el navegador puede
  // restaurar la página desde caché con el botón deshabilitado.
  useEffect(() => {
    const onPageShow = (event) => event.persisted && setRedirecting(false)
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  async function handleLogin() {
    setError(null)
    setRedirecting(true)
    try {
      await login(returnTo)
    } catch (err) {
      setError(err.message)
      setRedirecting(false)
    }
  }

  return (
    <div className="full-page-center">
      <div className="card auth-card">
        <h1>Bienvenido</h1>
        <p className="muted">
          Inicia sesión con tu cuenta de Spotify para crear jams y guardar lo que escuchas en ellos.
        </p>

        {!isSpotifyConfigured && (
          <div className="alert alert-warning">
            Falta configurar <code>VITE_SPOTIFY_CLIENT_ID</code> en <code>frontend/.env.local</code>.
            Después reinicia <code>npm run dev</code>.
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        <button
          type="button"
          className="btn btn-primary btn-lg"
          onClick={handleLogin}
          disabled={!isSpotifyConfigured || redirecting}
        >
          {redirecting ? 'Redirigiendo a Spotify…' : 'Iniciar sesión con Spotify'}
        </button>
      </div>
    </div>
  )
}
