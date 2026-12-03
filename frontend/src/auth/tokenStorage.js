// Persistencia de tokens en localStorage + notificación de cambios.
//
// Nota de seguridad: localStorage es accesible desde cualquier script de la
// página, así que un XSS podría leer los tokens. Es lo habitual en una SPA sin
// backend; si añades un backend, puedes mover el refresh token a una cookie
// httpOnly.

const STORAGE_KEY = 'spotify_tokens'
const listeners = new Set()

function notify(tokens) {
  for (const listener of listeners) listener(tokens)
}

export function loadTokens() {
  try {
    const tokens = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return tokens?.accessToken ? tokens : null
  } catch {
    return null
  }
}

/** Guarda la respuesta del endpoint /api/token de Spotify. */
export function saveTokens(response, previous = null) {
  const tokens = {
    accessToken: response.access_token,
    // Al refrescar, Spotify puede no devolver un refresh token nuevo.
    refreshToken: response.refresh_token ?? previous?.refreshToken ?? null,
    expiresAt: Date.now() + response.expires_in * 1000,
    scope: response.scope ?? previous?.scope ?? '',
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens))
  notify(tokens)
  return tokens
}

/** ¿La sesión actual incluye este permiso? */
export function hasScope(scope) {
  return (loadTokens()?.scope ?? '').split(' ').includes(scope)
}

export function clearTokens() {
  localStorage.removeItem(STORAGE_KEY)
  notify(null)
}

/** Se llama con los tokens nuevos (o null) cada vez que cambian. */
export function subscribeToTokens(listener) {
  listeners.add(listener)

  // Sincroniza entre pestañas: cerrar sesión en una la cierra en todas.
  const onStorage = (event) => {
    if (event.key === STORAGE_KEY) listener(loadTokens())
  }
  window.addEventListener('storage', onStorage)

  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
