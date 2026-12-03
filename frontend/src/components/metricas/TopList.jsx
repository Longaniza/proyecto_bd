const formatReproducciones = (n) => `${n} ${n === 1 ? 'reproducción' : 'reproducciones'}`

function Imagen({ url, redonda }) {
  return url ? (
    <img src={url} alt="" className={`top-img ${redonda ? 'top-img-round' : ''}`} loading="lazy" />
  ) : (
    <span className={`top-img top-img-fallback ${redonda ? 'top-img-round' : ''}`} aria-hidden="true">
      ♪
    </span>
  )
}

/** Datos a mostrar según el tipo de top. */
function describir(tipo, item) {
  if (tipo === 'artistas') return { imagen: item.imagen_url, nombre: item.nombre, detalle: null, redonda: true }
  if (tipo === 'albumes') return { imagen: item.cover_url, nombre: item.nombre, detalle: (item.artistas ?? []).join(', ') }
  if (tipo === 'generos') return { imagen: null, nombre: item.nombre, detalle: null, redonda: true }
  return {
    imagen: item.cover_url,
    nombre: item.titulo,
    detalle: [(item.artistas ?? []).join(', '), item.album_nombre].filter(Boolean).join(' · '),
  }
}

/** Lista numerada de un top (artistas, canciones, álbumes o géneros). */
export default function TopList({ tipo, items, compacta = false }) {
  return (
    <ol className={`top-list ${compacta ? 'top-list-compact' : ''}`}>
      {items.map((item) => {
        const { imagen, nombre, detalle, redonda } = describir(tipo, item)
        return (
          <li key={item.posicion} className="top-item">
            <span className="top-pos tabular">{item.posicion}</span>
            <Imagen url={imagen} redonda={redonda} />
            <span className="top-info">
              <span className="top-name">{nombre}</span>
              {detalle && <span className="top-detail muted">{detalle}</span>}
              {/* En pantallas pequeñas el contador va debajo del nombre para dejarle espacio */}
              <span className="top-count-inline muted">{formatReproducciones(item.reproducciones)}</span>
            </span>
            {!compacta && (
              <span className="top-count muted tabular" aria-hidden="true">
                {formatReproducciones(item.reproducciones)}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
