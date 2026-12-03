import { Link, useParams } from 'react-router'
import { jamErrorMessage } from '../api/jams'
import { getTop, TIPOS_TOP } from '../api/metricas'
import { Spinner } from '../components/Feedback'
import TopList from '../components/metricas/TopList'
import { useSpotifyQuery } from '../hooks/useSpotifyQuery'
import { formatFecha } from '../utils/jamFormat'

function TopDetalle({ tipo }) {
  const { titulo } = TIPOS_TOP[tipo]
  const { data, error, loading, reload } = useSpotifyQuery(() => getTop(tipo), [tipo])

  return (
    <div className="stack">
      <Link to="/" className="back-link">
        ← Inicio
      </Link>
      <div className="section-header">
        <div>
          <h1>Top 20 · {titulo}</h1>
          {data && (
            <span className="muted">
              Del {formatFecha(data.desde)} al {formatFecha(data.hasta)} · según tus jams finalizados
            </span>
          )}
        </div>
        <nav className="top-tabs" aria-label="Otros tops">
          {Object.entries(TIPOS_TOP).map(([t, info]) => (
            <Link key={t} to={`/top/${t}`} className={t === tipo ? 'active' : ''} aria-current={t === tipo ? 'page' : undefined}>
              {info.titulo}
            </Link>
          ))}
        </nav>
      </div>

      {error && (
        <div className="alert alert-error">
          <p>{jamErrorMessage(error)}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            Reintentar
          </button>
        </div>
      )}
      {loading && !data && <Spinner />}
      {data?.items.length === 0 && (
        <p className="card muted">Aún no hay datos de los últimos {data.dias} días.</p>
      )}
      {data?.tipo === tipo && data.items.length > 0 && (
        <section className={`card ${loading ? 'is-stale' : ''}`}>
          <TopList tipo={tipo} items={data.items} />
        </section>
      )}
    </div>
  )
}

/** /top/:tipo — top 20 de artistas, canciones, álbumes o géneros (RF-MET-001). */
export default function TopPage() {
  const { tipo } = useParams()
  if (!TIPOS_TOP[tipo]) {
    return (
      <div className="stack">
        <Link to="/" className="back-link">
          ← Inicio
        </Link>
        <div className="alert alert-error">Ese top no existe. Elige artistas, canciones, álbumes o géneros.</div>
      </div>
    )
  }
  // key: al cambiar de pestaña se monta de nuevo y no se mezclan datos de otro tipo
  return <TopDetalle key={tipo} tipo={tipo} />
}
