import { createContext, useContext } from 'react'

/**
 * Jam ACTIVO del usuario, compartido por toda la zona autenticada.
 * { activeJam, setActiveJam, clearActiveJam, loaded, songsVersion, notifySongAdded }
 *
 * songsVersion aumenta cada vez que se registra una canción en el jam activo,
 * para que la lista de canciones se recargue.
 */
export const ActiveJamContext = createContext(null)

export function useActiveJam() {
  const context = useContext(ActiveJamContext)
  if (!context) throw new Error('useActiveJam debe usarse dentro de <ActiveJamProvider>')
  return context
}
