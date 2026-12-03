import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { getJam, jamErrorMessage } from '../api/jams'
import { Spinner } from '../components/Feedback'
import { useActiveJam } from '../components/jams/ActiveJamContext'
import JamEditForm from '../components/jams/JamEditForm'
import JamSongList from '../components/jams/JamSongList'
import { JamStatusBadge, JamThumb, JamTimer } from '../components/jams/JamParts'
import { useFinishJam } from '../hooks/useFinishJam'
import { formatFechaFin } from '../utils/jamFormat'

/** Carga el jam; si se llegó desde una lista o al crearlo, se muestra al instante con esos datos. */
function useJam(jamId) {
  const location = useLocation()
  const inicial = location.state?.jam?.jam_id === Number(jamId) ? location.state.jam : null
  const [result, setResult] = useState({ jamId: inicial ? jamId : null, jam: inicial, error: null })

  useEffect(() => {
    let ignore = false
    getJam(jamId)
      .then((jam) => !ignore && setResult({ jamId, jam, error: null }))
      .catch((error) => !ignore && setResult({ jamId, jam: null, error }))
    return () => {
      ignore = true
    }
  }, [jamId])

  const setJam = useCallback((jam) => setResult({ jamId, jam, error: null }), [jamId])
  const vigente = result.jamId === jamId
  return { jam: vigente ? result.jam : null, error: vigente ? result.error : null, loading: !vigente, setJam }
}

/** Pantalla del jam: RF-JAM-001 (estado + cronómetro), 002 (editar) y 005 (terminar). */
export default function JamPage() {
  const { jamId } = useParams()
  const { jam, error, loading, setJam } = useJam(jamId)
  const [editing, setEditing] = useState(false)
  const { finish, finishingId, dialog: finishDialog } = useFinishJam(setJam)
  const { setActiveJam } = useActiveJam()

  // Al editar el jam activo, también se actualiza el nombre en "Escuchando ahora".
  const handleUpdate = useCallback(
    (actualizado) => {
      setJam(actualizado)
      if (actualizado.estado === 'ACTIVO') setActiveJam(actualizado)
    },
    [setJam, setActiveJam],
  )

  if (loading && !jam) return <Spinner />

  if (error || !jam) {
    return (
      <div className="stack">
        <Link to="/jams" className="back-link">
          ← Todos los jams
        </Link>
        <div className="alert alert-error">{jamErrorMessage(error)}</div>
      </div>
    )
  }

  const activo = jam.estado === 'ACTIVO'

  return (
    <div className="stack">
      <Link to="/jams" className="back-link">
        ← Todos los jams
      </Link>

      <section className={`card jam-hero ${activo ? 'jam-hero-active' : ''}`}>
        <JamThumb size="lg" />
        <div className="jam-hero-info">
          <JamStatusBadge jam={jam} />
          <h1>{jam.nombre}</h1>
          {jam.descripcion && <p className="jam-hero-desc">{jam.descripcion}</p>}

          <div className="jam-hero-timer">
            <span className="field-label">{activo ? 'Tiempo activo' : 'Duración total'}</span>
            <JamTimer jam={jam} className="jam-clock" />
            {!activo && jam.fecha_fin && <span className="muted">Finalizó {formatFechaFin(jam.fecha_fin)}</span>}
          </div>

          {!editing && (
            <div className="button-row">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
                Editar
              </button>
              {activo && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => finish(jam)}
                  disabled={finishingId === jam.jam_id}
                >
                  {finishingId === jam.jam_id ? 'Terminando…' : 'Terminar jam'}
                </button>
              )}
            </div>
          )}
          {finishDialog}
        </div>
      </section>

      {editing && <JamEditForm jam={jam} onUpdate={handleUpdate} onClose={() => setEditing(false)} />}

      <JamSongList jam={jam} />
    </div>
  )
}
