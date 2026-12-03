import { backendFetch } from './backend'

export const TIPOS_TOP = {
  artistas: { titulo: 'Artistas', singular: 'artista' },
  canciones: { titulo: 'Canciones', singular: 'canción' },
  albumes: { titulo: 'Álbumes', singular: 'álbum' },
  generos: { titulo: 'Géneros', singular: 'género' },
}

/** { dias, desde, hasta, canciones, artistas, albumes, generos } — top 5 de cada uno. */
export const getTopResumen = () => backendFetch('/metricas/top', { auth: true })

/** { dias, desde, hasta, tipo, items } — top 20 de canciones, artistas, álbumes o géneros. */
export const getTop = (tipo) => backendFetch(`/metricas/top/${tipo}`, { auth: true })

/** { dias, desde, hasta, canciones, artistas, albumes, generos } — cuántos distintos has escuchado en los últimos 30 días. */
export const getResumenEscuchas = () => backendFetch('/metricas/resumen', { auth: true })
