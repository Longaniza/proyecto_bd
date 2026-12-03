import { useEffect, useState } from 'react'
import { getPlaybackState } from '../api/spotify'
import { AuthError } from '../auth/spotifyAuth'

// La Web API de Spotify no envía eventos: hay que consultar periódicamente.
const POLL_MS = 5000
const ERROR_BACKOFF_MS = 15000

/**
 * Consulta lo que está sonando y se mantiene actualizado.
 * - Sondea cada POLL_MS.
 * - Si la canción termina antes del siguiente sondeo, consulta justo al terminar.
 * - Con pauseWhenHidden (por defecto) se pausa con la pestaña oculta y se reanuda
 *   al volver. Durante un jam activo se desactiva para no perder canciones
 *   (el navegador puede espaciar las consultas en segundo plano).
 *
 * Devuelve { playback, fetchedAt, error, loaded }:
 * playback es null si no hay nada reproduciéndose.
 */
export function useNowPlaying({ enabled = true, pauseWhenHidden = true } = {}) {
  const [state, setState] = useState({ playback: null, fetchedAt: 0, error: null, loaded: false })

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let inFlight = false
    let timer = null

    const schedule = (delay) => {
      clearTimeout(timer)
      timer = setTimeout(poll, delay)
    }

    function poll() {
      if (cancelled || inFlight || (pauseWhenHidden && document.hidden)) return
      inFlight = true

      getPlaybackState()
        .then((playback) => {
          if (cancelled) return
          setState({ playback, fetchedAt: Date.now(), error: null, loaded: true })

          let delay = POLL_MS
          if (playback?.is_playing && playback.item?.duration_ms) {
            const remaining = playback.item.duration_ms - playback.progress_ms
            delay = Math.max(1000, Math.min(POLL_MS, remaining + 800))
          }
          schedule(delay)
        })
        .catch((error) => {
          if (cancelled) return
          // Sesión inválida: AuthProvider se encarga de redirigir a /login.
          if (error instanceof AuthError) return
          setState((prev) => ({ ...prev, error, loaded: true }))
          schedule(error.retryAfter ? error.retryAfter * 1000 : ERROR_BACKOFF_MS)
        })
        .finally(() => {
          inFlight = false
        })
    }

    const onVisibilityChange = () => {
      if (!document.hidden) poll() // al volver, consulta de inmediato
      else if (pauseWhenHidden) clearTimeout(timer)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    poll()

    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, pauseWhenHidden])

  return state
}

/** Progreso estimado localmente entre sondeos, para que la barra avance fluida. */
export function useLiveProgress(playback, fetchedAt) {
  const [now, setNow] = useState(() => Date.now())
  const playing = Boolean(playback?.is_playing)

  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [playing, fetchedAt])

  if (!playback?.item) return 0
  const elapsed = playing ? Math.max(0, now - fetchedAt) : 0
  return Math.min(playback.progress_ms + elapsed, playback.item.duration_ms)
}
