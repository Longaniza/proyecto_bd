import { useEffect, useId, useRef } from 'react'

/**
 * Ventana modal de confirmación (usa <dialog> nativo: bloquea el fondo,
 * mantiene el foco dentro y se cierra con Esc). Al abrirse, el foco queda en
 * "Cancelar" (la opción segura si se pulsa Enter sin querer).
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Confirmar',
  confirmVariant = 'primary', // 'primary' | 'danger' (acciones que no se pueden deshacer)
  cancelLabel = 'Cancelar',
  busy = false,
  busyLabel = 'Procesando…',
  error = null,
  onConfirm,
  onCancel,
}) {
  const ref = useRef(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      // Esc: se cancela (salvo mientras se procesa)
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      // Clic en el fondo oscuro: también cancela
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel()
      }}
    >
      <div className="dialog-body">
        <h2 id={titleId}>{title}</h2>
        <div id={descId} className="dialog-text">
          {children}
        </div>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${confirmVariant === 'danger' ? 'btn-danger-solid' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
