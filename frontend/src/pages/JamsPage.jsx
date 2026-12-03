import { useEffect } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { jamErrorMessage, listJamsPagina } from '../api/jams'
import { Spinner } from '../components/Feedback'
import Pagination from '../components/Pagination'
import CreateJamButton from '../components/jams/CreateJamButton'
import { useActiveJam } from '../components/jams/ActiveJamContext'
import JamList from '../components/jams/JamList'
import { useFinishJam } from '../hooks/useFinishJam'
import { useSpotifyQuery } from '../hooks/useSpotifyQuery'

/** Página de la URL (?pagina=N); cualquier valor raro cuenta como la 1. */
function leerPagina(searchParams) {
  const n = Number(searchParams.get('pagina'))
  return Number.isInteger(n) && n >= 1 ? n : 1
}

const hrefDe = (n) => (n === 1 ? '/jams' : `/jams?pagina=${n}`)

/** RF-JAM-007: todos los jams del usuario, 20 por página. */
export default function JamsPage() {
  const [searchParams] = useSearchParams()
  const pagina = leerPagina(searchParams)
  const { data, error, loading, reload } = useSpotifyQuery(() => listJamsPagina(pagina), [pagina])
  const { finish, finishingId, dialog: finishDialog } = useFinishJam(reload)
  // El jam activo puede no estar en esta página: se toma del contexto.
  const { activeJam, loaded } = useActiveJam()
  const jams = data?.pagina === pagina ? data.jams : null

  // Al cambiar de página, volver arriba.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pagina])

  // ?pagina inválida (abc, 0, -2) o ?pagina=1: se deja la URL limpia.
  const enUrl = searchParams.get('pagina')
  if (enUrl !== null && enUrl !== String(pagina)) return <Navigate to={hrefDe(pagina)} replace />
  if (enUrl === '1') return <Navigate to="/jams" replace />

  // Página que ya no existe (p. ej. ?pagina=99): ir a la última.
  if (data && data.pagina === pagina && data.total > 0 && pagina > data.total_paginas) {
    return <Navigate to={hrefDe(data.total_paginas)} replace />
  }

  return (
    <div className="stack">
      <Link to="/" className="back-link">
        ← Inicio
      </Link>

      <div className="section-header">
        <div>
          <h1>Todos tus jams</h1>
          {data && (
            <span className="muted">
              {data.total} en total
              {data.total_paginas > 1 && ` · página ${data.pagina} de ${data.total_paginas}`}
            </span>
          )}
        </div>
        <CreateJamButton activeJam={activeJam} disabled={!loaded} />
      </div>

      {error && (
        <div className="alert alert-error">
          <p>{jamErrorMessage(error)}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            Reintentar
          </button>
        </div>
      )}
      {finishDialog}
      {loading && !data && <Spinner />}
      {data?.total === 0 && <p className="muted">Aún no has creado ningún jam.</p>}
      {(jams ?? data?.jams)?.length > 0 && (
        <section className={`card ${loading ? 'is-stale' : ''}`}>
          <JamList jams={jams ?? data.jams} onFinish={finish} finishingId={finishingId} />
        </section>
      )}
      {data && <Pagination pagina={pagina} totalPaginas={data.total_paginas} hrefDe={hrefDe} />}
    </div>
  )
}
