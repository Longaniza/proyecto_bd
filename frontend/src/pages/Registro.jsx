import { useState } from 'react'
import { BackendError, getMiRegistro } from '../api/backend'
import { pickImage } from '../api/spotify'
import { limpiarNombre, mensajeError, NOMBRE_MAX, registrarUsuario, validarNombre } from '../api/usuarios'
import { useAuth } from '../auth/AuthContext'
import { useDisponibilidadNombre } from '../hooks/useDisponibilidadNombre'

/**
 * Primer inicio de sesión: el usuario elige su nombre de usuario antes de usar
 * la app. El campo empieza con su nombre de Spotify; si ya lo usa otra persona,
 * se indica desde el principio.
 *
 * Al registrarse, ProtectedRoute lo lleva a donde iba (o al inicio).
 */
export default function Registro() {
  const { user, nombreSugerido, completarRegistro, logout } = useAuth()
  const [valor, setValor] = useState(nombreSugerido?.nombre_usuario ?? '')
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState(null)
  const [intentoEnviar, setIntentoEnviar] = useState(false)

  const limpio = limpiarNombre(valor)
  const errorLocal = validarNombre(limpio)
  // Para el nombre sugerido ya sabemos si está libre: se muestra sin esperar.
  const { comprobando, disponible, mensaje, error } = useDisponibilidadNombre(limpio, !errorLocal, nombreSugerido)
  const puedeGuardar = !errorLocal && !comprobando && disponible !== false && !guardando

  let estado = null // { tipo: 'ok' | 'error' | 'info', texto }
  if (errorLocal) estado = limpio || intentoEnviar ? { tipo: 'error', texto: errorLocal } : null
  else if (comprobando) estado = { tipo: 'info', texto: 'Comprobando disponibilidad…' }
  else if (disponible) estado = { tipo: 'ok', texto: '✓ Disponible' }
  else if (disponible === false) estado = { tipo: 'error', texto: mensaje || 'Ese nombre de usuario ya está en uso' }
  else if (error) estado = { tipo: 'info', texto: 'No se pudo comprobar ahora; se validará al continuar.' }

  async function handleSubmit(event) {
    event.preventDefault()
    setIntentoEnviar(true)
    if (!puedeGuardar) return
    setGuardando(true)
    setErrorGuardar(null)
    try {
      completarRegistro(await registrarUsuario(limpio))
    } catch (err) {
      if (err instanceof BackendError && err.status === 409 && /registrad/.test(err.detail ?? '')) {
        // Ya se registró (p. ej. desde otra pestaña): se carga su usuario y se entra.
        try {
          completarRegistro(await getMiRegistro())
          return
        } catch {
          // sigue abajo y muestra el error original
        }
      }
      setErrorGuardar(mensajeError(err))
      setGuardando(false)
    }
  }

  const avatar = pickImage(user?.images, 96)

  return (
    <div className="full-page-center">
      <form className="card auth-card registro-card" onSubmit={handleSubmit} noValidate>
        {avatar ? (
          <img src={avatar} alt="" className="avatar avatar-lg" />
        ) : (
          <span className="avatar avatar-lg avatar-fallback" aria-hidden="true">
            {(limpio || user?.display_name || '?')[0]}
          </span>
        )}
        <div className="stack-sm">
          <h1>¡Bienvenido!</h1>
          <p className="muted">Antes de empezar, elige tu nombre de usuario.</p>
        </div>

        <label className="form-field">
          <span>Nombre de usuario</span>
          <input
            value={valor}
            onChange={(e) => {
              setValor(e.target.value)
              setErrorGuardar(null)
            }}
            maxLength={NOMBRE_MAX + 20}
            autoComplete="off"
            aria-invalid={estado?.tipo === 'error'}
            aria-describedby="estado-nombre ayuda-nombre"
            autoFocus
          />
          <span className="form-field-footer">
            <small id="estado-nombre" className={`form-status form-status-${estado?.tipo ?? 'info'}`} aria-live="polite">
              {estado?.texto}
            </small>
            <small className="muted">
              {limpio.length}/{NOMBRE_MAX}
            </small>
          </span>
        </label>

        <p id="ayuda-nombre" className="muted form-hint">
          Lo tomamos de tu cuenta de Spotify. Debe ser único (sin distinguir mayúsculas ni acentos) y podrás cambiarlo
          después desde tu perfil.
        </p>

        {errorGuardar && <div className="alert alert-error">{errorGuardar}</div>}

        <div className="button-row">
          <button type="submit" className="btn btn-primary" disabled={guardando || comprobando}>
            {guardando ? 'Guardando…' : 'Continuar'}
          </button>
          {/* Cancelar el registro: no se crea el usuario y se vuelve a la pantalla de login. */}
          <button type="button" className="btn btn-secondary" onClick={logout} disabled={guardando}>
            Cancelar
          </button>
        </div>
      </form>
    </div>
  )
}
