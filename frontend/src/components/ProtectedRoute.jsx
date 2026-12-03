import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { ErrorMessage, FullPageSpinner } from './Feedback'

/**
 * Solo deja pasar a usuarios autenticados; al resto los manda a /login.
 * En el primer inicio de sesión, hasta que elija su nombre de usuario, solo
 * deja ver /registro.
 */
export default function ProtectedRoute() {
  const { status, error, retry, logout, necesitaRegistro } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageSpinner label="Verificando sesión…" />

  if (status === 'error') {
    return (
      <div className="full-page-center">
        <div className="card auth-card">
          <h1>No se pudo cargar tu sesión</h1>
          <ErrorMessage error={error} onRetry={() => retry().catch(() => {})} />
          <button type="button" className="btn btn-link" onClick={logout}>
            Cerrar sesión
          </button>
        </div>
      </div>
    )
  }

  if (status !== 'authenticated') {
    // Guardamos la ruta original para volver a ella después del login.
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  const enRegistro = location.pathname === '/registro'
  if (necesitaRegistro && !enRegistro) {
    // Se guarda a dónde iba para llevarlo ahí al terminar el registro.
    return <Navigate to="/registro" replace state={{ from: location }} />
  }
  // Registro completado (o ya estaba registrado): a donde iba, o al inicio.
  if (!necesitaRegistro && enRegistro) return <Navigate to={location.state?.from ?? '/'} replace />

  return <Outlet />
}
