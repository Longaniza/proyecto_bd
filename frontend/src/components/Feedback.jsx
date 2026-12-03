import { describeError } from '../api/spotify'

export function Spinner({ label = 'Cargando…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function FullPageSpinner({ label }) {
  return (
    <div className="full-page-center">
      <Spinner label={label} />
    </div>
  )
}

export function ErrorMessage({ error, onRetry }) {
  return (
    <div className="alert alert-error">
      <p>{describeError(error)}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  )
}
