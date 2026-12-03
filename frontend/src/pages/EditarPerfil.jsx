import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import {
  actualizarNombre,
  getMiUsuario,
  limpiarNombre,
  mensajeError,
  NOMBRE_MAX,
  validarNombre,
} from '../api/usuarios'
import { useAuth } from '../auth/AuthContext'
import { Spinner } from '../components/Feedback'
import { useDisponibilidadNombre } from '../hooks/useDisponibilidadNombre'
import { useSpotifyQuery } from '../hooks/useSpotifyQuery'

/** Vuelve a la pantalla anterior; si se entró directo a /perfil (sin historial), va al inicio. */
function useVolver() {
  const navigate = useNavigate()
  const location = useLocation()
  // React Router marca con key "default" la primera entrada del historial de la app.
  return () => (location.key === 'default' ? navigate('/', { replace: true }) : navigate(-1))
}

function FormularioNombre({ usuario, onGuardado }) {
  const actual = usuario.nombre_usuario
  const volver = useVolver()
  const [valor, setValor] = useState(actual)
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState(null)
  const [guardadoComo, setGuardadoComo] = useState(null)
  const [tocado, setTocado] = useState(false) // el usuario ya escribió o intentó guardar

  const limpio = limpiarNombre(valor)
  const errorLocal = validarNombre(limpio)
  const sinCambios = limpio === actual
  const { comprobando, disponible, mensaje, error } = useDisponibilidadNombre(limpio, !errorLocal && !sinCambios)

  const puedeGuardar = !errorLocal && !sinCambios && !comprobando && disponible !== false && !guardando
  const recienGuardado = sinCambios && guardadoComo === actual

  let estado = null // { tipo: 'ok' | 'error' | 'info', texto }
  if (errorLocal) estado = { tipo: 'error', texto: errorLocal }
  else if (recienGuardado) estado = { tipo: 'ok', texto: '✓ Nombre actualizado' }
  else if (sinCambios) {
    // Al abrir la pantalla solo se informa; si el usuario escribe su mismo nombre, es un error.
    estado = tocado
      ? { tipo: 'error', texto: 'Ese ya es tu nombre de usuario actual' }
      : { tipo: 'info', texto: 'Escribe un nombre de usuario nuevo' }
  }
  else if (comprobando) estado = { tipo: 'info', texto: 'Comprobando disponibilidad…' }
  else if (disponible) estado = { tipo: 'ok', texto: '✓ Disponible' }
  else if (disponible === false) estado = { tipo: 'error', texto: mensaje || 'Ese nombre de usuario ya está en uso' }
  else if (error) estado = { tipo: 'info', texto: 'No se pudo comprobar ahora; se validará al guardar.' }

  async function handleSubmit(event) {
    event.preventDefault()
    setTocado(true)
    if (!puedeGuardar) return
    setGuardando(true)
    setErrorGuardar(null)
    try {
      const actualizado = await actualizarNombre(limpio)
      onGuardado(actualizado)
      setValor(actualizado.nombre_usuario)
      setGuardadoComo(actualizado.nombre_usuario)
    } catch (err) {
      setErrorGuardar(mensajeError(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form className="card jam-form" onSubmit={handleSubmit} noValidate>
      <label className="form-field">
        <span>Nombre de usuario</span>
        <input
          value={valor}
          onChange={(e) => {
            setValor(e.target.value)
            setTocado(true)
            setGuardadoComo(null)
            setErrorGuardar(null)
          }}
          maxLength={NOMBRE_MAX + 20}
          autoComplete="off"
          aria-invalid={estado?.tipo === 'error'}
          aria-describedby="estado-nombre"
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

      <p className="muted form-hint">
        Debe ser único: no puede coincidir con el de otro usuario (sin distinguir mayúsculas ni acentos).
        Es el nombre que se muestra en la app; tu nombre en Spotify no cambia.
      </p>

      {errorGuardar && <div className="alert alert-error">{errorGuardar}</div>}

      <div className="button-row">
        <button type="submit" className="btn btn-primary" disabled={guardando || comprobando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={volver} disabled={guardando}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

/** Pantalla para editar el nombre de usuario (USUARIO.nombre_usuario). */
export default function EditarPerfil() {
  const { registro, setRegistro } = useAuth()
  // Normalmente el registro ya está en el contexto (se carga al iniciar sesión).
  // Si el backend no respondió entonces, se pide aquí. Tras guardar, manda el
  // contexto (setRegistro), que tiene el nombre nuevo.
  const { data, error, loading, reload } = useSpotifyQuery(getMiUsuario, [])
  const usuario = registro ?? data?.usuario

  return (
    <div className="stack narrow">
      <Link to="/" className="back-link">
        ← Inicio
      </Link>
      <h1>Tu perfil</h1>

      {!usuario && loading && <Spinner />}
      {!usuario && error && (
        <div className="alert alert-error">
          <p>{mensajeError(error)}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            Reintentar
          </button>
        </div>
      )}
      {usuario && <FormularioNombre key={usuario.usuario_id} usuario={usuario} onGuardado={setRegistro} />}
    </div>
  )
}
