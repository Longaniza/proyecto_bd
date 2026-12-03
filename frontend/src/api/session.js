import { API_URL } from '../config'
import { BackendError, backendFetch } from './backend'

// Tras iniciar sesión con Spotify se pregunta al backend si el usuario ya está
// registrado en la app. Si el backend no está disponible la app sigue
// funcionando: solo se registra un aviso en la consola.
//
// Los tokens de Spotify no se guardan en el backend: viajan en el header
// Authorization de cada petición.
//
// No usa backendFetch a propósito: aquí se usa exactamente el token recibido
// (backendFetch podría refrescarlo por su cuenta).

const TIMEOUT_MS = 8000

/**
 * POST /auth/sesion → { registrado, usuario, nombre_sugerido }.
 * En el primer inicio de sesión registrado=false y el usuario debe elegir su
 * nombre (/registro); nombre_sugerido trae su nombre de Spotify.
 */
export function consultarSesion(tokens) {
  if (!tokens?.accessToken) return Promise.resolve(null)

  const promise = fetch(`${API_URL}/auth/sesion`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).then(async (response) => {
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw new BackendError(`API ${response.status}: ${body?.detail ?? response.statusText}`, response.status)
    }
    return response.json()
  })

  promise.catch((error) => console.warn('No se pudo consultar la sesión en el backend:', error.message))
  return promise
}

/**
 * POST /auth/cerrar-sesion → { jam_finalizado_id }.
 * Termina el jam activo del usuario, si tiene uno. Se llama antes de borrar los
 * tokens, porque el backend los necesita para saber quién es el usuario.
 * Aquí sí se usa backendFetch: si el token expiró, conviene refrescarlo para
 * poder terminar el jam.
 */
export function cerrarSesionEnBackend() {
  return backendFetch('/auth/cerrar-sesion', {
    auth: true,
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}
