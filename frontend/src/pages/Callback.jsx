import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { describeError } from '../api/spotify'
import { useAuth } from '../auth/AuthContext'
import { FullPageSpinner } from '../components/Feedback'

/** Spotify redirige aquí con ?code=...&state=... (o ?error=...). */
export default function Callback() {
  const { finishLogin } = useAuth()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    finishLogin(search)
      .then((returnTo) => !cancelled && navigate(returnTo, { replace: true }))
      .catch((err) => !cancelled && setError(err))
    return () => {
      cancelled = true
    }
  }, [search, finishLogin, navigate])

  if (!error) return <FullPageSpinner label="Completando inicio de sesión…" />

  return (
    <div className="full-page-center">
      <div className="card auth-card">
        <h1>No se pudo iniciar sesión</h1>
        <div className="alert alert-error">{describeError(error)}</div>
        <Link to="/login" replace className="btn btn-primary">
          Volver a intentarlo
        </Link>
      </div>
    </div>
  )
}
