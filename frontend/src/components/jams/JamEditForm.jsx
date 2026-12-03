import { useState } from 'react'
import { jamErrorMessage, updateJam } from '../../api/jams'

/**
 * RF-JAM-002: editar nombre y descripción.
 * onUpdate(jam) se llama con el jam guardado; onClose() cuando todo terminó bien.
 */
export default function JamEditForm({ jam, onUpdate, onClose }) {
  const [nombre, setNombre] = useState(jam.nombre)
  const [descripcion, setDescripcion] = useState(jam.descripcion ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    const nombreLimpio = nombre.trim()
    if (!nombreLimpio) {
      setError('El nombre no puede quedar vacío.')
      return
    }

    const cambios = {}
    if (nombreLimpio !== jam.nombre) cambios.nombre = nombreLimpio
    const descripcionLimpia = descripcion.trim() || null
    if (descripcionLimpia !== (jam.descripcion ?? null)) cambios.descripcion = descripcionLimpia

    setSaving(true)
    setError(null)
    try {
      if (Object.keys(cambios).length > 0) onUpdate(await updateJam(jam.jam_id, cambios))
      onClose()
    } catch (err) {
      setError(jamErrorMessage(err))
      setSaving(false)
    }
  }

  return (
    <form className="card jam-form" onSubmit={handleSubmit}>
      <h2>Editar jam</h2>

      <label className="form-field">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required autoFocus />
        <small className="muted">{nombre.length}/100</small>
      </label>

      <label className="form-field">
        <span>Descripción (opcional)</span>
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="¿De qué va este jam?"
        />
        <small className="muted">{descripcion.length}/500</small>
      </label>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="button-row">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
