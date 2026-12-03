import { useEffect, useState } from 'react'
import { comprobarNombre } from '../api/usuarios'

const ESPERA_MS = 400

/**
 * Comprueba en el backend si el nombre está libre, 400 ms después de dejar de escribir.
 *
 * `inicial` ({ nombre_usuario, disponible, mensaje }) es un resultado que ya se
 * conoce (p. ej. el nombre sugerido al registrarse): para ese nombre se usa
 * directamente, sin esperar ni volver a consultar.
 */
export function useDisponibilidadNombre(nombre, activo, inicial = null) {
  const [resultado, setResultado] = useState(() =>
    inicial ? { nombre: inicial.nombre_usuario, disponible: inicial.disponible, mensaje: inicial.mensaje } : { nombre: null },
  )
  const conocido = resultado.nombre === nombre && resultado.error === undefined

  useEffect(() => {
    if (!activo || conocido) return
    let ignorar = false
    const id = setTimeout(() => {
      comprobarNombre(nombre)
        .then((r) => !ignorar && setResultado({ nombre, disponible: r.disponible, mensaje: r.mensaje }))
        .catch((error) => !ignorar && setResultado({ nombre, error }))
    }, ESPERA_MS)
    return () => {
      ignorar = true
      clearTimeout(id)
    }
  }, [nombre, activo, conocido])

  const vigente = activo && resultado.nombre === nombre
  return { comprobando: activo && !vigente, ...(vigente ? resultado : {}) }
}
