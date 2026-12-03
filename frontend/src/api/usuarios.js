import { BackendError, backendFetch } from './backend'

export const NOMBRE_MIN = 3
export const NOMBRE_MAX = 50 // VARCHAR(50)

/** Igual que en el backend: quita espacios al inicio/fin y los repetidos. */
export const limpiarNombre = (valor) => valor.trim().split(/\s+/).filter(Boolean).join(' ')

export function validarNombre(limpio) {
  if (limpio.length < NOMBRE_MIN) return `Debe tener al menos ${NOMBRE_MIN} caracteres`
  if (limpio.length > NOMBRE_MAX) return `Debe tener como máximo ${NOMBRE_MAX} caracteres`
  return null
}

export const getMiUsuario = () => backendFetch('/usuarios/me', { auth: true })

/** { nombre_usuario, disponible, mensaje } */
export const comprobarNombre = (nombre) =>
  backendFetch(`/usuarios/disponibilidad?${new URLSearchParams({ nombre_usuario: nombre })}`, { auth: true })

export const actualizarNombre = (nombre) =>
  backendFetch('/usuarios/me', {
    auth: true,
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre_usuario: nombre }),
  })

/**
 * POST /usuarios — primer inicio de sesión: crea el usuario con el nombre
 * elegido. Devuelve la sesión { registrado: true, usuario }.
 */
export const registrarUsuario = (nombre) =>
  backendFetch('/usuarios', {
    auth: true,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre_usuario: nombre }),
  })

export function mensajeError(error) {
  if (error instanceof BackendError) return error.detail || error.message
  if (error instanceof TypeError) return 'No se pudo conectar con la API. ¿Está corriendo FastAPI?'
  return error?.message || 'Ocurrió un error inesperado.'
}
