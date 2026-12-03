import { Link } from 'react-router'
import { jamErrorMessage } from '../../api/jams'
import { getTopResumen, TIPOS_TOP } from '../../api/metricas'
import { useSpotifyQuery } from '../../hooks/useSpotifyQuery'
import { Spinner } from '../Feedback'
import { useActiveJam } from '../jams/ActiveJamContext'
import TopList from './TopList'

/**
 * RF-MET-001: top 5 de artistas, canciones, álbumes y géneros de los últimos 30 días
 * (jams finalizados). Cada sección lleva a su top 20.
 */
export default function TopSection() {
  // Al crear o terminar un jam cambia el jam activo: se recalcula el top
  // (las escuchas de un jam cuentan cuando se finaliza).
  const { activeJam } = useActiveJam()
  const { data, error, loading, reload } = useSpotifyQuery(getTopResumen, [activeJam?.jam_id ?? null])

  const vacio = data && Object.keys(TIPOS_TOP).every((tipo) => !data[tipo]?.length)

  return (
    <section className="stack-sm">
      <div className="section-header">
        <div>
          <h2>Tu top</h2>
          <span className="muted">Últimos {data?.dias ?? 30} días · según tus jams finalizados</span>
        </div>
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
      {vacio && (
        <p className="card muted">
          Aún no hay datos. Cuando termines un jam, aquí verás tus artistas, canciones y álbumes más escuchados.
        </p>
      )}

      {data && !vacio && (
        <div className={`top-grid ${loading ? 'is-stale' : ''}`}>
          {Object.entries(TIPOS_TOP).map(([tipo, { titulo }]) => (
            <Link key={tipo} to={`/top/${tipo}`} className="card top-card" aria-label={`Ver top 20 de ${titulo.toLowerCase()}`}>
              <div className="top-card-header">
                <h3>{titulo}</h3>
                <span className="top-card-more">Ver top 20 →</span>
              </div>
              {data[tipo].length > 0 ? (
                <TopList tipo={tipo} items={data[tipo]} compacta />
              ) : (
                <p className="muted">Sin datos todavía.</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
