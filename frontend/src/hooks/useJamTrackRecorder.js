import { useEffect, useRef } from 'react'
import { BackendError } from '../api/backend'
import { registerJamTrack } from '../api/jams'

const RETRY_MS = 20000
// Errores que no se arreglan reintentando (jam finalizado, no existe, datos inválidos).
const PERMANENTES = new Set([400, 404, 409, 422])

function datosDeCancion(item) {
  return {
    spotify_track_id: item.id,
    titulo: item.name,
    artistas: (item.artists ?? []).map((a) => a.name).filter(Boolean).slice(0, 20),
    album: item.album?.name ?? null,
    isrc: item.external_ids?.isrc ?? null,
    duracion_ms: item.duration_ms ?? null,
  }
}

/**
 * Mientras haya un jam activo, registra en el backend cada canción nueva que
 * empieza a sonar en Spotify (playback viene de useNowPlaying).
 *
 * - Solo canciones (no podcasts, anuncios ni archivos locales) y solo si se
 *   están reproduciendo, no en pausa.
 * - Un fallo temporal (sin red, Deezer ocupado) se reintenta a los 20 s.
 * - Si otra pestaña registra la misma canción, el backend responde "repetida".
 */
export function useJamTrackRecorder(jam, playback, onRecorded) {
  const ultimaRegistrada = useRef(null) // "jamId:trackId"
  const pendiente = useRef(null) // { clave, enCurso, falloEn }

  const jamId = jam?.jam_id
  const item = playback?.item
  const trackId =
    playback?.is_playing && item?.type === 'track' && !item.is_local && item.id ? item.id : null

  useEffect(() => {
    if (!jamId || !trackId) return
    const clave = `${jamId}:${trackId}`
    if (clave === ultimaRegistrada.current) return

    const p = pendiente.current
    if (p?.clave === clave && (p.enCurso || Date.now() - p.falloEn < RETRY_MS)) return

    pendiente.current = { clave, enCurso: true }
    registerJamTrack(jamId, datosDeCancion(item))
      .then((resultado) => {
        ultimaRegistrada.current = clave
        pendiente.current = null
        if (resultado.registrada) onRecorded?.(resultado)
      })
      .catch((error) => {
        if (error instanceof BackendError && PERMANENTES.has(error.status)) {
          ultimaRegistrada.current = clave
          pendiente.current = null
        } else {
          pendiente.current = { clave, enCurso: false, falloEn: Date.now() }
        }
      })
    // playback cambia en cada consulta: así se reintenta tras un fallo temporal.
  }, [jamId, trackId, item, playback, onRecorded])
}
