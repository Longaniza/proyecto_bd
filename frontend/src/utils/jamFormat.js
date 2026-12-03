const pad = (n) => String(n).padStart(2, '0')

/** 3725 -> "01:02:05" (horas, minutos y segundos). */
export function formatDuracion(totalSegundos) {
  const s = Math.max(0, Math.floor(totalSegundos))
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

const formatoFecha = new Intl.DateTimeFormat('es', { day: '2-digit', month: '2-digit', year: 'numeric' })
const formatoHora = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' })

/**
 * RF-JAM-006: fecha de finalización.
 * - Si terminó hoy: hora y minuto ("21:45").
 * - Si terminó otro día: día, mes y año ("28/11/2026").
 */
export function formatFechaFin(iso, ahora = new Date()) {
  const fecha = new Date(iso)
  return fecha.toDateString() === ahora.toDateString() ? formatoHora.format(fecha) : formatoFecha.format(fecha)
}

/** Fecha con día, mes y año ("29/11/2026"). */
export const formatFecha = (iso) => formatoFecha.format(new Date(iso))

/** Hora y minuto en la zona horaria del navegador ("21:45"). */
export const formatHora = (iso) => formatoHora.format(new Date(iso))

/** Duración de una canción en segundos -> "5:54". Sin duración: texto vacío (no se muestra). */
export function formatDuracionCancion(segundos) {
  if (segundos == null) return ''
  const s = Math.max(0, Math.round(segundos))
  return `${Math.floor(s / 60)}:${pad(s % 60)}`
}
