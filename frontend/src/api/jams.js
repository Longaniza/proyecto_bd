import { BackendError, backendFetch } from './backend'

// Cada jam se marca con el instante en que se recibió (recibidoEn). El
// cronómetro avanza localmente a partir de duracion_segundos, que calcula el
// servidor; así no depende de que el reloj del navegador esté en hora.
const conMarca = (jam) => ({ ...jam, recibidoEn: Date.now() })

const jsonBody = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** Pantalla principal: los 5 jams más recientes. */
export const listUltimosJams = () => backendFetch('/jams/ultimos', { auth: true }).then((jams) => jams.map(conMarca))

/**
 * "Todos tus jams": una página de 20 (pagina empieza en 1).
 * → { pagina, por_pagina, total, total_paginas, jams }
 */
export const listJamsPagina = (pagina) =>
  backendFetch(`/jams?pagina=${pagina}`, { auth: true }).then((r) => ({ ...r, jams: r.jams.map(conMarca) }))

/** El jam ACTIVO del usuario, o null. */
export const getJamActivo = () =>
  backendFetch('/jams/activo', { auth: true }).then((jam) => (jam ? conMarca(jam) : null))

export const getJam = (jamId) => backendFetch(`/jams/${jamId}`, { auth: true }).then(conMarca)

export const createJam = () => backendFetch('/jams', { auth: true, method: 'POST' }).then(conMarca)

/** cambios: { nombre?, descripcion? } — descripcion null la borra. */
export const updateJam = (jamId, cambios) =>
  backendFetch(`/jams/${jamId}`, { auth: true, ...jsonBody('PATCH', cambios) }).then(conMarca)

/** Registra en el jam la canción detectada en Spotify (backend la busca en Deezer). */
export const registerJamTrack = (jamId, cancion) =>
  backendFetch(`/jams/${jamId}/canciones`, { auth: true, ...jsonBody('POST', cancion) })

/** Canciones escuchadas durante el jam, sin repetidos, en orden de primera escucha. */
export const listJamTracks = (jamId) => backendFetch(`/jams/${jamId}/canciones`, { auth: true })

export const finishJam = (jamId) =>
  backendFetch(`/jams/${jamId}/finalizar`, { auth: true, method: 'POST' }).then(conMarca)

// --- Utilidades --------------------------------------------------------------

export function jamErrorMessage(error) {
  if (error instanceof BackendError) {
    if (error.status === 404) return 'Este jam no existe o no te pertenece.'
    return error.detail || error.message
  }
  if (error instanceof TypeError) return 'No se pudo conectar con la API. ¿Está corriendo FastAPI?'
  return error?.message || 'Ocurrió un error inesperado.'
}
