import { AuthError, getValidAccessToken, refreshTokens } from '../auth/spotifyAuth'

const API_BASE = 'https://api.spotify.com/v1'

export class SpotifyApiError extends Error {
  name = 'SpotifyApiError'

  constructor(message, status, retryAfter = null) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter // segundos, en respuestas 429
  }
}

function request(path, token, options) {
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${token}` },
  })
}

/**
 * fetch autenticado contra la Web API de Spotify.
 * - Añade el Bearer token (refrescándolo si está por expirar).
 * - Si Spotify responde 401, refresca el token y reintenta una vez.
 */
export async function spotifyFetch(path, options = {}) {
  let response = await request(path, await getValidAccessToken(), options)

  if (response.status === 401) {
    const { accessToken } = await refreshTokens()
    response = await request(path, accessToken, options)
    if (response.status === 401) throw new AuthError('La sesión ya no es válida.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const retryAfter = Number(response.headers.get('Retry-After')) || null
    throw new SpotifyApiError(body?.error?.message || response.statusText, response.status, retryAfter)
  }

  return response.status === 204 ? null : response.json()
}

// --- Endpoints ---------------------------------------------------------------

export const getCurrentUser = () => spotifyFetch('/me')

/** Estado de reproducción actual. Devuelve null si no hay nada activo (204). */
export const getPlaybackState = () => spotifyFetch('/me/player?additional_types=track,episode')

// --- Utilidades --------------------------------------------------------------

/** Imagen más pequeña que siga midiendo al menos `minSize` px. */
export function pickImage(images, minSize = 64) {
  if (!images?.length) return null
  const sorted = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))
  return (sorted.find((img) => (img.width ?? Infinity) >= minSize) ?? sorted.at(-1)).url
}

/** Mensaje legible para mostrar al usuario. */
export function describeError(error) {
  if (error instanceof SpotifyApiError) {
    if (error.status === 403) {
      return 'Spotify rechazó la petición (403). Si tu app está en modo desarrollo, agrega tu cuenta en "User Management" del dashboard de Spotify.'
    }
    if (error.status === 429) {
      return 'Demasiadas peticiones a Spotify. Espera unos segundos y vuelve a intentarlo.'
    }
    return `Error de Spotify (${error.status}): ${error.message}`
  }
  if (error instanceof TypeError) return 'No se pudo conectar con Spotify. Revisa tu conexión.'
  return error?.message || 'Ocurrió un error inesperado.'
}
