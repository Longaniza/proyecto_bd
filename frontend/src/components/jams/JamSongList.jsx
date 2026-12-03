import { jamErrorMessage, listJamTracks } from '../../api/jams'
import { useSpotifyQuery } from '../../hooks/useSpotifyQuery'
import { formatDuracionCancion, formatFecha, formatHora } from '../../utils/jamFormat'
import { Spinner } from '../Feedback'
import { useActiveJam } from './ActiveJamContext'

const formatReproducciones = (n) => `${n} ${n === 1 ? 'reproducción' : 'reproducciones'}`

/**
 * Canciones escuchadas durante el jam: número, portada, título, artista(s),
 * álbum, fecha y hora de escucha y duración. Cada canción aparece una sola vez
 * (con la fecha y hora de la primera vez que sonó durante el jam) y con su
 * número de reproducciones.
 */
export default function JamSongList({ jam }) {
  const { activeJam, songsVersion } = useActiveJam()
  const esElActivo = activeJam?.jam_id === jam.jam_id
  // Si es el jam activo, se recarga cada vez que se registra una canción.
  const version = esElActivo ? songsVersion : 0
  const { data: canciones, error, loading, reload } = useSpotifyQuery(
    () => listJamTracks(jam.jam_id),
    [jam.jam_id, jam.estado, version],
  )

  return (
    <section className="card">
      <div className="section-header">
        <h2>Canciones del jam</h2>
        {canciones?.length > 0 && (
          <span className="muted">
            {canciones.length} {canciones.length === 1 ? 'canción' : 'canciones'}
          </span>
        )}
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
        {loading && !canciones && <Spinner />}
        {canciones?.length === 0 && (
          <p className="muted">
            {jam.estado === 'ACTIVO'
              ? 'Aún no hay canciones. Lo que escuches en Spotify mientras el jam esté activo aparecerá aquí.'
              : 'No se registraron canciones durante este jam.'}
          </p>
        )}

        {canciones?.length > 0 && (
          <ol className={`song-list ${loading ? 'is-stale' : ''}`}>
            <li className="song-row song-row-head" aria-hidden="true">
              <span>#</span>
              <span />
              <span>Título · Artista · Álbum</span>
              <span>Escuchada</span>
              <span className="song-duration">Duración</span>
            </li>
            {canciones.map((c) => {
              const veces = formatReproducciones(c.reproducciones)
              return (
                <li key={c.cancion_id} className="song-row">
                  <span className="song-number tabular">{c.numero}</span>
                  {c.cover_url ? (
                    <img src={c.cover_url} alt="" className="song-cover" loading="lazy" />
                  ) : (
                    <span className="song-cover song-cover-fallback" aria-hidden="true">
                      ♪
                    </span>
                  )}
                  <span className="song-info">
                    <span className="song-title">{c.titulo}</span>
                    <span className="song-meta muted">
                      {c.artistas?.length > 0 && <span className="song-artists">{c.artistas.join(', ')}</span>}
                      {c.artistas?.length > 0 && <span aria-hidden="true"> · </span>}
                      <span className="song-album">{c.album_nombre}</span>
                    </span>
                    <span
                      className="song-date-inline muted tabular"
                      aria-label={`Escuchada el ${formatFecha(c.fecha_escucha)} a las ${formatHora(c.fecha_escucha)}, ${veces}`}
                    >
                      {formatFecha(c.fecha_escucha)} · {formatHora(c.fecha_escucha)}
                      {` · ${veces}`}
                    </span>
                  </span>
                  <span className="song-date muted tabular" aria-hidden="true">
                    <span>{formatFecha(c.fecha_escucha)}</span>
                    <span className="song-time">{formatHora(c.fecha_escucha)}</span>
                    <span className="song-plays">{veces}</span>
                  </span>
                  <span className="song-duration muted tabular">{formatDuracionCancion(c.duration)}</span>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}
