import { Link } from 'react-router'

/** Números a mostrar: siempre la primera, la última y las vecinas de la actual; '…' en los huecos. */
function paginasVisibles(actual, total) {
  const set = new Set([1, total, actual - 1, actual, actual + 1].filter((n) => n >= 1 && n <= total))
  const ordenadas = [...set].sort((a, b) => a - b)
  const resultado = []
  ordenadas.forEach((n, i) => {
    if (i > 0 && n - ordenadas[i - 1] > 1) resultado.push(`hueco-${n}`)
    resultado.push(n)
  })
  return resultado
}

/**
 * Paginación con enlaces (?pagina=N): se puede volver atrás con el navegador y
 * compartir el enlace de una página concreta.
 *
 * Siempre se muestra; con una sola página (20 jams o menos) "Anterior" y
 * "Siguiente" quedan desactivados.
 */
export default function Pagination({ pagina, totalPaginas: total, hrefDe }) {
  const totalPaginas = Math.max(1, total) // sin jams también se muestra "1"
  const anterior = pagina > 1 ? pagina - 1 : null
  const siguiente = pagina < totalPaginas ? pagina + 1 : null

  return (
    <nav className="pagination" aria-label="Paginación">
      {anterior ? (
        <Link to={hrefDe(anterior)} className="btn btn-secondary btn-sm" rel="prev">
          ← Anterior
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm is-disabled" aria-disabled="true">
          ← Anterior
        </span>
      )}

      <ol className="pagination-pages">
        {paginasVisibles(pagina, totalPaginas).map((n) =>
          typeof n === 'string' ? (
            <li key={n} className="pagination-gap" aria-hidden="true">
              …
            </li>
          ) : (
            <li key={n}>
              <Link
                to={hrefDe(n)}
                className={n === pagina ? 'active' : ''}
                aria-current={n === pagina ? 'page' : undefined}
                aria-label={`Página ${n}`}
              >
                {n}
              </Link>
            </li>
          ),
        )}
      </ol>
      <span className="pagination-compact muted" aria-hidden="true">
        {pagina} / {totalPaginas}
      </span>

      {siguiente ? (
        <Link to={hrefDe(siguiente)} className="btn btn-secondary btn-sm" rel="next">
          Siguiente →
        </Link>
      ) : (
        <span className="btn btn-secondary btn-sm is-disabled" aria-disabled="true">
          Siguiente →
        </span>
      )}
    </nav>
  )
}
