import { Link } from 'react-router'
import { JamListStatus, JamThumb } from './JamParts'

/** Lista de jams. Cada fila abre la pantalla del jam; los activos tienen botón "Terminar". */
export default function JamList({ jams, onFinish, finishingId }) {
  return (
    <ul className="jam-list">
      {jams.map((jam) => (
        <li key={jam.jam_id} className={`jam-item ${jam.estado === 'ACTIVO' ? 'jam-item-active' : ''}`}>
          <Link to={`/jams/${jam.jam_id}`} state={{ jam }} className="jam-item-link">
            <JamThumb />
            <span className="jam-item-info">
              <span className="jam-item-name">{jam.nombre}</span>
              {jam.descripcion && <span className="jam-item-desc">{jam.descripcion}</span>}
            </span>
            <JamListStatus jam={jam} />
          </Link>
          {jam.estado === 'ACTIVO' && onFinish && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onFinish(jam)}
              disabled={finishingId === jam.jam_id}
            >
              {finishingId === jam.jam_id ? 'Terminando…' : 'Terminar'}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
