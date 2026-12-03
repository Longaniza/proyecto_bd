import { useCallback, useEffect, useMemo, useState } from 'react'
import { cerrarSesionEnBackend, consultarSesion } from '../api/session'
import { getCurrentUser } from '../api/spotify'
import { AuthContext } from './AuthContext'
import {
  AuthError,
  completeLogin,
  getValidAccessToken,
  logout as clearSession,
  redirectToSpotifyLogin,
} from './spotifyAuth'
import { loadTokens, subscribeToTokens } from './tokenStorage'

/**
 * status:
 *  - 'loading'          comprobando la sesión guardada
 *  - 'authenticated'    hay tokens válidos y perfil cargado
 *  - 'unauthenticated'  no hay sesión
 *  - 'error'            hay tokens pero no se pudo cargar el perfil (p. ej. sin red)
 *
 * necesitaRegistro: autenticado en Spotify pero es su primer inicio de sesión y
 * aún no eligió su nombre de usuario (no existe en la tabla USUARIO). Mientras
 * tanto ProtectedRoute solo deja ver /registro.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [error, setError] = useState(null)
  // Fila de USUARIO en el backend (nombre_usuario editable). null si el backend no respondió.
  const [registro, setRegistro] = useState(null)
  // Primer inicio de sesión: { nombre_usuario, disponible, mensaje } con su nombre de Spotify.
  const [nombreSugerido, setNombreSugerido] = useState(null)
  const [status, setStatus] = useState(() => (loadTokens() ? 'loading' : 'unauthenticated'))

  // Respuesta de POST /auth/sesion o POST /usuarios. null = el backend no respondió
  // (se deja entrar igual, como antes).
  const aplicarSesion = useCallback((sesion) => {
    if (!sesion) return
    if (sesion.registrado) {
      setRegistro(sesion.usuario)
      setNombreSugerido(null)
    } else {
      setRegistro(null)
      setNombreSugerido(sesion.nombre_sugerido)
    }
  }, [])

  // Carga el perfil y, en paralelo, registra la sesión en el backend
  // (¿existe en la tabla USUARIO?). Un fallo del backend no impide entrar.
  // Solo actualiza estado al terminar las peticiones.
  const fetchProfile = useCallback(
    () =>
      // Primero aseguramos un token vigente (lo refresca si expiró) para que
      // el perfil y la sincronización usen el mismo.
      getValidAccessToken()
        .then(() => Promise.all([getCurrentUser(), consultarSesion(loadTokens()).catch(() => null)]))
        .then(
          ([profile, sesion]) => {
            setUser(profile)
            aplicarSesion(sesion)
            setError(null)
            setStatus('authenticated')
            return profile
          },
          (err) => {
            setUser(null)
            setError(err)
            // Un AuthError ya borró los tokens; cualquier otro error deja la
            // sesión guardada para poder reintentar.
            setStatus(err instanceof AuthError ? 'unauthenticated' : 'error')
            throw err
          },
        ),
    [aplicarSesion],
  )

  const loadUser = useCallback(() => {
    setStatus('loading')
    setError(null)
    return fetchProfile()
  }, [fetchProfile])

  // Restaurar la sesión al cargar la app (el estado inicial ya es 'loading').
  useEffect(() => {
    if (loadTokens()) fetchProfile().catch(() => {})
  }, [fetchProfile])

  // Tokens borrados (logout, refresh fallido u otra pestaña): cerrar sesión.
  useEffect(
    () =>
      subscribeToTokens((tokens) => {
        if (!tokens) {
          setUser(null)
          setRegistro(null)
          setNombreSugerido(null)
          setStatus('unauthenticated')
        }
      }),
    [],
  )

  const login = useCallback((returnTo) => redirectToSpotifyLogin(returnTo), [])

  const finishLogin = useCallback(
    async (search) => {
      const { returnTo } = await completeLogin(search)
      await loadUser()
      return returnTo
    },
    [loadUser],
  )

  // Primero el backend termina el jam activo (necesita el token para saber quién
  // es el usuario) y después se borran los tokens. Si el backend no responde, la
  // sesión se cierra igual: el jam quedará activo hasta que el usuario lo termine.
  const logout = useCallback(async () => {
    try {
      await cerrarSesionEnBackend()
    } catch (err) {
      console.warn('No se pudo terminar el jam activo al cerrar sesión:', err.message)
    }
    clearSession()
    setError(null)
  }, [])

  // Nombre a mostrar en la app: el nombre de usuario del backend o, si no está
  // disponible, el de Spotify.
  const nombreUsuario = registro?.nombre_usuario ?? user?.display_name ?? user?.id ?? ''

  const necesitaRegistro = status === 'authenticated' && registro === null && nombreSugerido !== null

  const value = useMemo(
    () => ({
      user,
      status,
      error,
      isAuthenticated: status === 'authenticated',
      registro,
      setRegistro,
      necesitaRegistro,
      nombreSugerido,
      completarRegistro: aplicarSesion,
      nombreUsuario,
      login,
      finishLogin,
      logout,
      retry: loadUser,
    }),
    [user, status, error, registro, necesitaRegistro, nombreSugerido, aplicarSesion, nombreUsuario, login, finishLogin, logout, loadUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
