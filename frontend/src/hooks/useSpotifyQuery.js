import { useCallback, useEffect, useState } from 'react'

/**
 * Ejecuta una petición a Spotify y expone { data, error, loading, reload }.
 * Si la sesión expira, AuthProvider se entera vía tokenStorage y
 * ProtectedRoute redirige a /login automáticamente.
 *
 * `deps` deben ser valores primitivos (strings, números...).
 */
export function useSpotifyQuery(fetcher, deps = []) {
  const [reloadCount, setReloadCount] = useState(0)
  const requestKey = JSON.stringify([...deps, reloadCount])
  // Guardamos a qué petición corresponde el resultado: si no coincide con la
  // actual, es que la nueva sigue en curso (loading) y no hace falta setState.
  const [result, setResult] = useState({ key: null, data: null, error: null })

  useEffect(() => {
    let ignore = false
    fetcher()
      .then((data) => !ignore && setResult({ key: requestKey, data, error: null }))
      .catch((error) => !ignore && setResult({ key: requestKey, data: null, error }))
    return () => {
      ignore = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  const loading = result.key !== requestKey
  const reload = useCallback(() => setReloadCount((n) => n + 1), [])

  // Mientras carga se conservan los datos anteriores (p. ej. al cambiar de periodo).
  return { data: result.data, error: loading ? null : result.error, loading, reload }
}
