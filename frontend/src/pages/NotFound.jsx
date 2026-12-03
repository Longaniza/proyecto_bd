import { Link } from 'react-router'

export default function NotFound() {
  return (
    <div className="full-page-center">
      <div className="card auth-card">
        <h1>404</h1>
        <p className="muted">Esta página no existe.</p>
        <Link to="/" className="btn btn-primary">
          Ir al inicio
        </Link>
      </div>
    </div>
  )
}
