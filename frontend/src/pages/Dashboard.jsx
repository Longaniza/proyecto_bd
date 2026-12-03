import { useEffect } from 'react'
import { logBackendStatus } from '../api/backendStatus'
import { useAuth } from '../auth/AuthContext'
import ProfileCard from '../components/ProfileCard'
import JamsSection from '../components/jams/JamsSection'
import ListeningSummary from '../components/metricas/ListeningSummary'
import TopSection from '../components/metricas/TopSection'

export default function Dashboard() {
  const { user } = useAuth()

  // El estado de la API se escribe en la consola del navegador en vez de mostrarse en pantalla.
  useEffect(() => {
    logBackendStatus()
  }, [])

  return (
    <div className="stack">
      <ProfileCard user={user} />

      <ListeningSummary />

      <TopSection />

      <JamsSection />
    </div>
  )
}
