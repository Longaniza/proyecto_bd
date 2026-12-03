import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { createJam, jamErrorMessage } from '../../api/jams'
import ConfirmDialog from '../ConfirmDialog'
import { useActiveJam } from './ActiveJamContext'

/**
 * RF-JAM-001: crea un jam (tras confirmarlo en una ventana) y redirige a su pantalla.
 * Si ya hay uno activo, en su lugar lleva a ese jam (solo se permite uno a la vez).
 */
export default function CreateJamButton({ activeJam, disabled = false }) {
  const navigate = useNavigate()
  const { setActiveJam } = useActiveJam()
  const [confirmando, setConfirmando] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(null)

  if (activeJam) {
    return (
      <Link to={`/jams/${activeJam.jam_id}`} state={{ jam: activeJam }} className="btn btn-primary btn-sm">
        Ir al jam activo
      </Link>
    )
  }

  function abrir() {
    setError(null)
    setConfirmando(true)
  }

  function cancelar() {
    setConfirmando(false)
    setError(null)
  }

  async function handleCreate() {
    setCreating(true)
    setError(null)
    try {
      const jam = await createJam()
      setActiveJam(jam)
      setConfirmando(false)
      navigate(`/jams/${jam.jam_id}`, { state: { jam } })
    } catch (err) {
      setError(jamErrorMessage(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" onClick={abrir} disabled={disabled}>
        + Crear jam
      </button>
      <ConfirmDialog
        open={confirmando}
        title="¿Crear un jam nuevo?"
        confirmLabel="Crear jam"
        busy={creating}
        busyLabel="Creando…"
        error={error}
        onConfirm={handleCreate}
        onCancel={cancelar}
      >
        <p>
          Se creará un jam y empezará a contar el tiempo. Mientras esté activo, las canciones que escuches en Spotify
          se agregarán a su lista.
        </p>
      </ConfirmDialog>
    </>
  )
}
