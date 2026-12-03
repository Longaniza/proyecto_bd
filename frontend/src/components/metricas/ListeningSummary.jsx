import { getResumenEscuchas } from '../../api/metricas'
import { useSpotifyQuery } from '../../hooks/useSpotifyQuery'
import { useActiveJam } from '../jams/ActiveJamContext'

const CIFRAS = [
  { clave: 'canciones', singular: 'canción', plural: 'canciones' },
  { clave: 'artistas', singular: 'artista', plural: 'artistas' },
  { clave: 'albumes', singular: 'álbum', plural: 'álbumes' },
  { clave: 'generos', singular: 'género', plural: 'géneros' },
]

/**
 * Cuántas canciones, artistas, álbumes y géneros distintos has escuchado en los últimos
 * 30 días, en todos tus jams (incluido el activo). Se actualiza cada vez que se
 * registra una canción.
 */
export default function ListeningSummary() {
  const { activeJam, songsVersion } = useActiveJam()
  const { data, error, loading, reload } = useSpotifyQuery(getResumenEscuchas, [
    activeJam?.jam_id ?? null,
    songsVersion,
  ])

  return (
    <section className="card stack-sm" aria-labelledby="resumen-escuchas-titulo">
      <div className="section-header">
        <h2 id="resumen-escuchas-titulo">Lo que has escuchado</h2>
        <span className="muted">Últimos {data?.dias ?? 30} días · en todos tus jams</span>
      </div>

      {error ? (
        <div className="alert alert-error">
          <p>No se pudo cargar el resumen.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            Reintentar
          </button>
        </div>
      ) : (
        <dl className={`summary-grid ${loading && data ? 'is-stale' : ''}`} aria-busy={loading}>
          {CIFRAS.map(({ clave, singular, plural }) => {
            const valor = data?.[clave]
            return (
              <div key={clave} className="summary-item">
                <dt>{valor === 1 ? singular : plural}</dt>
                <dd>{valor ?? '–'}</dd>
              </div>
            )
          })}
        </dl>
      )}
    </section>
  )
}
