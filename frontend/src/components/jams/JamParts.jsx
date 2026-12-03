import { useJamDuration } from '../../hooks/useJamDuration'
import { formatDuracion, formatFechaFin } from '../../utils/jamFormat'

/** Ícono del jam (los jams no tienen foto). */
export function JamThumb({ size = 'sm' }) {
  return (
    <span className={`jam-thumb jam-thumb-${size} jam-thumb-fallback`} aria-hidden="true">
      ♫
    </span>
  )
}

export function JamStatusBadge({ jam }) {
  const activo = jam.estado === 'ACTIVO'
  return <span className={`jam-badge ${activo ? 'jam-badge-active' : ''}`}>{activo ? 'Activo' : 'Finalizado'}</span>
}

/** Cronómetro HH:MM:SS que se actualiza segundo a segundo mientras el jam está activo. */
export function JamTimer({ jam, className = '' }) {
  const segundos = useJamDuration(jam)
  return (
    <span className={`tabular ${className}`} aria-label={`Duración ${formatDuracion(segundos)}`}>
      {formatDuracion(segundos)}
    </span>
  )
}

/** En listas: cronómetro si está activo, fecha de finalización si no (RF-JAM-006). */
export function JamListStatus({ jam }) {
  if (jam.estado === 'ACTIVO') {
    return (
      <span className="jam-list-status">
        <JamStatusBadge jam={jam} />
        <JamTimer jam={jam} />
      </span>
    )
  }
  return (
    <span className="jam-list-status muted">
      Finalizó {formatFechaFin(jam.fecha_fin)}
    </span>
  )
}
