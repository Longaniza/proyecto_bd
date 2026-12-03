import { Link } from 'react-router'
import { jamErrorMessage, listUltimosJams } from '../../api/jams'
import { useFinishJam } from '../../hooks/useFinishJam'
import { useSpotifyQuery } from '../../hooks/useSpotifyQuery'
import { Spinner } from '../Feedback'
import CreateJamButton from './CreateJamButton'
import JamList from './JamList'

/** Pantalla principal: últimos 5 jams (RF-JAM-006), crear (001), terminar (005) y "Ver todos" (007). */
export default function JamsSection() {
  const { data: jams, error, loading, reload } = useSpotifyQuery(listUltimosJams, [])
  const { finish, finishingId, dialog: finishDialog } = useFinishJam(reload)
  const activeJam = jams?.find((jam) => jam.estado === 'ACTIVO')

  return (
    <section className="card">
      <div className="section-header">
        <h2>Tus jams</h2>
        <div className="button-row">
          <CreateJamButton activeJam={activeJam} disabled={!jams} />
          <Link to="/jams" className="btn btn-secondary btn-sm">
            Ver todos
          </Link>
        </div>
      </div>

      <div className="section-body">
        {error && (
          <div className="alert alert-error">
            <p>{jamErrorMessage(error)}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
              Reintentar
            </button>
          </div>
        )}
        {loading && !jams && <Spinner />}
        {jams?.length === 0 && <p className="muted">Aún no has creado ningún jam.</p>}
        {jams?.length > 0 && <JamList jams={jams} onFinish={finish} finishingId={finishingId} />}
        {finishDialog}
      </div>
    </section>
  )
}
