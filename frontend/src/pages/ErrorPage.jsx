import { isRouteErrorResponse, useRouteError } from 'react-router'

/** errorElement de la ruta raíz: captura errores de render no controlados. */
export default function ErrorPage() {
  const error = useRouteError()
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Error desconocido'

  return (
    <div className="full-page-center">
      <div className="card auth-card">
        <h1>Algo salió mal</h1>
        <div className="alert alert-error">{message}</div>
        <a href="/" className="btn btn-primary">
          Recargar la app
        </a>
      </div>
    </div>
  )
}
