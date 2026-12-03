import { Link, useLocation } from 'react-router'
import { describeError, pickImage } from '../api/spotify'
import { useAuth } from '../auth/AuthContext'
import { hasScope } from '../auth/tokenStorage'
import { useJamTrackRecorder } from '../hooks/useJamTrackRecorder'
import { useLiveProgress, useNowPlaying } from '../hooks/useNowPlaying'
import { useActiveJam } from './jams/ActiveJamContext'
import { JamTimer } from './jams/JamParts'

const REQUIRED_SCOPE = 'user-read-playback-state'

const DEVICE_LABELS = {
  Computer: 'computadora',
  Smartphone: 'teléfono',
  Tablet: 'tablet',
  Speaker: 'bocina',
  TV: 'TV',
  CastAudio: 'Chromecast',
  CastVideo: 'Chromecast',
  GameConsole: 'consola',
  Automobile: 'auto',
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function Equalizer() {
  return (
    <span className="equalizer" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  )
}

function Shell({ jam, children, className = '' }) {
  return (
    <section className={`card now-playing ${className}`}>
      <div className="now-playing-header">
        <p className="eyebrow">
          Escuchando ahora
          {jam && (
            <>
              {' · en '}
              <Link to={`/jams/${jam.jam_id}`} state={{ jam }} className="link">
                {jam.nombre}
              </Link>
            </>
          )}
        </p>
        {jam && (
          <span className="now-playing-jam-timer" title="Tiempo que lleva activo el jam">
            Jam activo <JamTimer jam={jam} />
          </span>
        )}
      </div>
      {children}
    </section>
  )
}

/** Recuadro con la canción (o episodio) que el usuario está escuchando. */
export default function NowPlaying({ jam }) {
  const scopeGranted = hasScope(REQUIRED_SCOPE)
  // Con un jam activo se sigue consultando aunque la pestaña esté en segundo
  // plano, para registrar todas las canciones del jam.
  const { playback, fetchedAt, error, loaded } = useNowPlaying({
    enabled: scopeGranted,
    pauseWhenHidden: !jam,
  })
  const { notifySongAdded } = useActiveJam()
  useJamTrackRecorder(jam, playback, notifySongAdded)
  const progress = useLiveProgress(playback, fetchedAt)
  const { login } = useAuth()
  const location = useLocation()

  if (!scopeGranted) {
    return (
      <Shell jam={jam} className="now-playing-empty">
        <p className="muted">
          Para ver lo que estás escuchando, la app necesita un permiso nuevo de Spotify.
        </p>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => login(`${location.pathname}${location.search}`)}
        >
          Conceder permiso
        </button>
      </Shell>
    )
  }

  if (!loaded) {
    return (
      <Shell jam={jam} className="now-playing-empty">
        <p className="muted">Consultando Spotify…</p>
      </Shell>
    )
  }

  const item = playback?.item

  if (!item) {
    const message =
      playback?.currently_playing_type === 'ad'
        ? 'Hay un anuncio sonando.'
        : 'No estás escuchando nada en este momento. Pon algo en Spotify y aparecerá aquí.'
    return (
      <Shell jam={jam} className="now-playing-empty">
        <p className="muted">{message}</p>
        {error && <p className="now-playing-error">{describeError(error)}</p>}
      </Shell>
    )
  }

  const isEpisode = item.type === 'episode'
  const cover = pickImage(isEpisode ? item.images ?? item.show?.images : item.album?.images, 160)
  const subtitle = isEpisode ? item.show?.name : item.artists?.map((a) => a.name).join(', ')
  const context = isEpisode ? 'Podcast' : item.album?.name
  const device = playback.device
  const percent = item.duration_ms ? (progress / item.duration_ms) * 100 : 0

  return (
    <Shell jam={jam}>
      {/* key: al cambiar de canción se vuelve a montar y se anima la entrada */}
      <div className="now-playing-body" key={item.id ?? item.uri}>
        {cover ? (
          <img src={cover} alt="" className="now-playing-cover" />
        ) : (
          <span className="now-playing-cover now-playing-cover-fallback">♪</span>
        )}

        <div className="now-playing-info">
          <div className="now-playing-status">
            {playback.is_playing ? (
              <>
                <Equalizer /> Reproduciendo
              </>
            ) : (
              <>❚❚ En pausa</>
            )}
            {device && (
              <span className="muted">
                · en {device.name}
                {DEVICE_LABELS[device.type] ? ` (${DEVICE_LABELS[device.type]})` : ''}
              </span>
            )}
          </div>

          <span className="sr-only" aria-live="polite">
            Sonando: {item.name}
            {subtitle ? `, de ${subtitle}` : ''}
          </span>
          <a href={item.external_urls?.spotify} target="_blank" rel="noreferrer" className="now-playing-title">
            {item.name}
          </a>
          {subtitle && <span className="now-playing-artist">{subtitle}</span>}
          {context && <span className="muted now-playing-album">{context}</span>}

          <div className="now-playing-progress">
            <span className="tabular">{formatTime(progress)}</span>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Progreso de la canción"
              aria-valuemin={0}
              aria-valuemax={Math.round(item.duration_ms / 1000)}
              aria-valuenow={Math.round(progress / 1000)}
            >
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <span className="tabular">{formatTime(item.duration_ms)}</span>
          </div>

          {error && <p className="now-playing-error">{describeError(error)} Reintentando…</p>}
        </div>
      </div>
    </Shell>
  )
}
