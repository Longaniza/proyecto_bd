import { useEffect, useState } from 'react'

/**
 * Segundos que lleva (o duró) un jam.
 * - ACTIVO: duracion_segundos del servidor + lo transcurrido desde que se recibió,
 *   re-renderizando varias veces por segundo para que el reloj no "salte".
 * - FINALIZADO: duración fija.
 */
export function useJamDuration(jam) {
  const activo = jam?.estado === 'ACTIVO'
  const [ahora, setAhora] = useState(() => Date.now())

  useEffect(() => {
    if (!activo) return
    const id = setInterval(() => setAhora(Date.now()), 250)
    return () => clearInterval(id)
  }, [activo])

  if (!jam) return 0
  if (!activo) return jam.duracion_segundos
  return jam.duracion_segundos + Math.max(0, Math.floor((ahora - jam.recibidoEn) / 1000))
}
