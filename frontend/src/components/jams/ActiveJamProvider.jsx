import { useCallback, useEffect, useMemo, useState } from 'react'
import { getJamActivo } from '../../api/jams'
import { ActiveJamContext } from './ActiveJamContext'

/**
 * Carga una vez si hay un jam activo. Después se mantiene al día sin volver a
 * consultar: crear un jam llama a setActiveJam y terminarlo a clearActiveJam.
 */
export function ActiveJamProvider({ children }) {
  const [state, setState] = useState({ activeJam: null, loaded: false })
  const [songsVersion, setSongsVersion] = useState(0)

  useEffect(() => {
    let ignore = false
    getJamActivo()
      .then((jam) => !ignore && setState({ activeJam: jam, loaded: true }))
      // Si la API no responde no hay forma de saberlo: se trata como "sin jam activo".
      .catch(() => !ignore && setState({ activeJam: null, loaded: true }))
    return () => {
      ignore = true
    }
  }, [])

  const setActiveJam = useCallback((jam) => setState({ activeJam: jam, loaded: true }), [])

  const clearActiveJam = useCallback(
    (jamId) =>
      setState((prev) =>
        prev.activeJam && (jamId == null || prev.activeJam.jam_id === jamId) ? { ...prev, activeJam: null } : prev,
      ),
    [],
  )

  const notifySongAdded = useCallback(() => setSongsVersion((v) => v + 1), [])

  const value = useMemo(
    () => ({ ...state, setActiveJam, clearActiveJam, songsVersion, notifySongAdded }),
    [state, setActiveJam, clearActiveJam, songsVersion, notifySongAdded],
  )

  return <ActiveJamContext.Provider value={value}>{children}</ActiveJamContext.Provider>
}
