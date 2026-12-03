import { SPOTIFY_CLIENT_ID, SPOTIFY_REDIRECT_URI, SPOTIFY_SCOPES } from '../config'
import { generateCodeChallenge, generateRandomString } from './pkce'
import { clearTokens, loadTokens, saveTokens } from './tokenStorage'

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'

const VERIFIER_KEY = 'spotify_code_verifier'
const STATE_KEY = 'spotify_auth_state'
const RETURN_TO_KEY = 'spotify_return_to'

/** Error que indica que no hay sesión válida y hay que volver a iniciar sesión. */
export class AuthError extends Error {
  name = 'AuthError'
}

async function requestToken(params) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...params }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new AuthError(data.error_description || data.error || `Error ${response.status} al pedir el token`)
  }
  return data
}

// ---------------------------------------------------------------------------
// 1. Redirigir a Spotify
// ---------------------------------------------------------------------------

export async function redirectToSpotifyLogin(returnTo = '/') {
  if (!SPOTIFY_CLIENT_ID) {
    throw new Error('Falta VITE_SPOTIFY_CLIENT_ID en .env.local')
  }

  const verifier = generateRandomString(64)
  const challenge = await generateCodeChallenge(verifier)
  const state = generateRandomString(16)

  sessionStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)
  sessionStorage.setItem(RETURN_TO_KEY, returnTo)

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: SPOTIFY_CLIENT_ID,
    scope: SPOTIFY_SCOPES.join(' '),
    redirect_uri: SPOTIFY_REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  })

  window.location.assign(`${AUTHORIZE_URL}?${params}`)
}

// ---------------------------------------------------------------------------
// 2. Volver de Spotify (/callback) e intercambiar el code por tokens
// ---------------------------------------------------------------------------

// En desarrollo, <StrictMode> ejecuta los efectos dos veces. Un code de
// autorización solo se puede canjear una vez, así que reutilizamos la promesa.
const pendingCallbacks = new Map()

export function completeLogin(search) {
  if (!pendingCallbacks.has(search)) {
    pendingCallbacks.set(search, exchangeCode(new URLSearchParams(search)))
  }
  return pendingCallbacks.get(search)
}

async function exchangeCode(params) {
  const error = params.get('error')
  if (error) {
    throw new AuthError(
      error === 'access_denied'
        ? 'Cancelaste el inicio de sesión en Spotify.'
        : `Spotify devolvió un error: ${error}`,
    )
  }

  const code = params.get('code')
  const state = params.get('state')
  const expectedState = sessionStorage.getItem(STATE_KEY)
  const verifier = sessionStorage.getItem(VERIFIER_KEY)
  const returnTo = safeReturnTo(sessionStorage.getItem(RETURN_TO_KEY))

  if (!code) throw new AuthError('Spotify no devolvió un código de autorización.')
  if (!state || state !== expectedState) {
    throw new AuthError('La respuesta de Spotify no coincide con la solicitud (state inválido).')
  }
  if (!verifier) throw new AuthError('No se encontró el code_verifier. Vuelve a iniciar sesión.')

  try {
    const data = await requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
      code_verifier: verifier,
    })
    saveTokens(data)
    return { returnTo }
  } finally {
    sessionStorage.removeItem(VERIFIER_KEY)
    sessionStorage.removeItem(STATE_KEY)
    sessionStorage.removeItem(RETURN_TO_KEY)
  }
}

// ---------------------------------------------------------------------------
// 3. Mantener la sesión: refresh token
// ---------------------------------------------------------------------------

const EXPIRY_MARGIN_MS = 60_000
let refreshPromise = null

/** Refresca el access token. Llamadas simultáneas comparten la misma petición. */
export function refreshTokens() {
  refreshPromise ??= (async () => {
    const current = loadTokens()
    if (!current?.refreshToken) {
      clearTokens()
      throw new AuthError('La sesión expiró. Inicia sesión de nuevo.')
    }
    try {
      const data = await requestToken({
        grant_type: 'refresh_token',
        refresh_token: current.refreshToken,
      })
      return saveTokens(data, current)
    } catch (error) {
      // Solo cerramos sesión si Spotify rechazó el refresh token; un fallo de
      // red no debería expulsar al usuario.
      if (error instanceof AuthError) clearTokens()
      throw error
    }
  })().finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

/** Devuelve un access token vigente, refrescándolo si está por expirar. */
export async function getValidAccessToken() {
  const tokens = loadTokens()
  if (!tokens) throw new AuthError('No has iniciado sesión.')
  if (Date.now() < tokens.expiresAt - EXPIRY_MARGIN_MS) return tokens.accessToken
  return (await refreshTokens()).accessToken
}

// ---------------------------------------------------------------------------
// 4. Cerrar sesión
// ---------------------------------------------------------------------------

/** Spotify no ofrece un endpoint para revocar tokens: basta con borrarlos. */
export function logout() {
  clearTokens()
}

/** Evita redirecciones abiertas: solo se aceptan rutas internas ("/algo"). */
export function safeReturnTo(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/'
}
