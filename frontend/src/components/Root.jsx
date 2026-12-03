import { Outlet } from 'react-router'
import { AuthProvider } from '../auth/AuthProvider'

// AuthProvider va dentro del router para poder usar hooks como useNavigate.
export default function Root() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}
