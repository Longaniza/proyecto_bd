import { AuthError, getValidAccessToken, refreshTokens } from '../auth/spotifyAuth'
import { API_URL } from '../config'

export class BackendError extends Error {
  name = 'BackendError'

  constructor(message, status, detail = null) {
    super(message)
    this.status = status
    this.detail = detail // mensaje legible devuelto por FastAPI
  }
}

async function request(path, token, options) {
  const headers = { ...options.headers }
  if (token) headers.Authorization = `Bearer ${token}`
  return fetch(`${API_URL}${path}`, { ...options, headers })
}

/**
 * fetch contra la API de FastAPI.
 * Con `auth: true` envía el access token de Spotify; si la API responde 401,
 * refresca el token y reintenta una vez.
 */
export async function backendFetch(path, { auth = false, ...options } = {}) {
  let response = await request(path, auth ? await getValidAccessToken() : null, options)

  if (auth && response.status === 401) {
    const { accessToken } = await refreshTokens()
    response = await request(path, accessToken, options)
    if (response.status === 401) throw new AuthError('La sesión ya no es válida.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const detail =
      typeof body?.detail === 'string'
        ? body.detail
        : Array.isArray(body?.detail) // errores de validación (422)
          ? body.detail.map((e) => e.msg).join('. ')
          : response.statusText
    throw new BackendError(`API ${response.status}: ${detail}`, response.status, detail)
  }

  return response.status === 204 ? null : response.json()
}

export const getHealth = () => backendFetch('/health')
export const getBackendMe = () => backendFetch('/me', { auth: true })
export const getMiRegistro = () => backendFetch('/usuarios/me', { auth: true })
