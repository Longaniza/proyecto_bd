import { useCallback, useState } from 'react'
import { finishJam, jamErrorMessage } from '../api/jams'
import ConfirmDialog from '../components/ConfirmDialog'
import { useActiveJam } from '../components/jams/ActiveJamContext'

/**
 * RF-JAM-005: terminar un jam, con confirmación en una ventana.
 *
 * Devuelve `finish(jam)` (abre la ventana), `finishingId` (jam que se está
 * terminando) y `dialog` (la ventana, que el componente debe renderizar).
 */
export function useFinishJam(onFinished) {
  const [pendiente, setPendiente] = useState(null) // jam a confirmar
  const [finishingId, setFinishingId] = useState(null)
  const [error, setError] = useState(null)
  const { clearActiveJam } = useActiveJam()

  const finish = useCallback((jam) => {
    setError(null)
    setPendiente(jam)
  }, [])

  const cancelar = useCallback(() => {
    setPendiente(null)
    setError(null)
  }, [])

  const confirmar = useCallback(async () => {
    if (!pendiente) return
    setFinishingId(pendiente.jam_id)
    setError(null)
    try {
      const actualizado = await finishJam(pendiente.jam_id)
      clearActiveJam(pendiente.jam_id)
      setPendiente(null)
      onFinished?.(actualizado)
    } catch (err) {
      setError(jamErrorMessage(err))
    } finally {
      setFinishingId(null)
    }
  }, [pendiente, onFinished, clearActiveJam])

  const dialog = (
    <ConfirmDialog
      open={pendiente !== null}
      title="¿Terminar este jam?"
      confirmLabel="Terminar jam"
      confirmVariant="danger"
      busy={finishingId !== null}
      busyLabel="Terminando…"
      error={error}
      onConfirm={confirmar}
      onCancel={cancelar}
    >
      <p>
        Se terminará <strong>{pendiente?.nombre}</strong>. Dejarán de agregarse canciones y no se puede volver a
        activar.
      </p>
    </ConfirmDialog>
  )

  return { finish, finishingId, dialog }
}
