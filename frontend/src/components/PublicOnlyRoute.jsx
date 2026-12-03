import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { FullPageSpinner } from './Feedback'

/** Rutas como /login: si ya hay sesión, no tiene sentido mostrarlas. */
export default function PublicOnlyRoute() {
  const { status } = useAuth()

  if (status === 'loading') return <FullPageSpinner label="Verificando sesión…" />
  if (status === 'authenticated') return <Navigate to="/" replace />

  return <Outlet />
}
