import { API_URL } from '../config'
import { getBackendMe, getHealth, getMiRegistro } from './backend'

const formatDate = (iso) =>
  new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

const describeRegistro = ({ usuario }) =>
  `usuario_id ${usuario.usuario_id} · registrado ${formatDate(usuario.fecha_registro)}`

const describeError = (error) => (error instanceof TypeError ? 'Sin conexión' : error.message)

const COMPROBACIONES = [
  ['GET /health', getHealth, (d) => `Estado: ${d.status}`],
  ['GET /me (protegida)', getBackendMe, (u) => `Autenticado como ${u.display_name ?? u.id}`],
  ['GET /usuarios/me (BD)', getMiRegistro, describeRegistro],
]

/**
 * Comprueba la conexión con la API de FastAPI y escribe el resultado en la
 * consola del navegador (DevTools → Console). No muestra nada en pantalla.
 */
export async function logBackendStatus() {
  const resultados = await Promise.allSettled(COMPROBACIONES.map(([, consultar]) => consultar()))
  const todoOk = resultados.every((r) => r.status === 'fulfilled')

  console.groupCollapsed(`%cAPI de FastAPI ${todoOk ? '✓ conectada' : '✗ con errores'} (${API_URL})`, `color: ${todoOk ? '#1ed760' : '#f43f5e'}`)
  resultados.forEach((resultado, i) => {
    const [etiqueta, , describir] = COMPROBACIONES[i]
    if (resultado.status === 'fulfilled') console.info(`✓ ${etiqueta}: ${describir(resultado.value)}`)
    else console.error(`✗ ${etiqueta}: ${describeError(resultado.reason)}`)
  })
  if (resultados[0].status === 'rejected' && resultados[0].reason instanceof TypeError) {
    console.warn(`No se pudo conectar con ${API_URL}. ¿Está corriendo "fastapi dev app/main.py"?`)
  }
  console.groupEnd()
}
